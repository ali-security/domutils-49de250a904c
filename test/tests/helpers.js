var makeDom = require("../utils").makeDom;
var helpers = require("../..");
var assert = require("assert");

/* globals Proxy, Reflect, Symbol */

// Counts array reads to detect repeated membership scans. Arrays derived from
// the instrumented one (by `slice`, `filter` and the like) are instrumented as
// well, so a scan over a working copy of the input is counted too.
function countReads(nodes) {
	var reads = 0;
	var species = {};
	function instrument(array) {
		return new Proxy(array, {
			get: function(target, property, receiver) {
				if (property === "constructor") {
					return species;
				}
				reads++;
				return Reflect.get(target, property, receiver);
			}
		});
	}
	species[Symbol.species] = function(length) {
		return instrument(new Array(length));
	};
	return [instrument(nodes), function() { return reads; }];
}

function makeNode(name, parent) {
	return { type: "tag", name: name, attribs: {}, children: [], parent: parent || null };
}

function repeat(markup, count) {
	return new Array(count + 1).join(markup);
}

function range(start, end) {
	var result = [];
	for (; start < end; start++) {
		result.push(start);
	}
	return result;
}

// Maps each sorted node to its index in `nodes`, so that orders are checked by
// identity rather than by structural equality.
function positions(sorted, nodes) {
	return sorted.map(function(node) {
		return nodes.indexOf(node);
	});
}

// Sorts nodes by comparing them, as uniqueSort does for fewer than 32 nodes.
// The sort is not stable on every Node version, but it is deterministic, so
// the same input sorted with the same comparisons has the same order.
function compareSort(nodes) {
	return nodes.slice().sort(function(a, b) {
		var relative = helpers.compareDocumentPosition(a, b);
		if (relative & 2) {
			return -1;
		} else if (relative & 4) {
			return 1;
		}
		return 0;
	});
}

// Builds `depth` nested divs below a root div and returns the deepest one.
// When `read` is given, it is called on every read of a nested div's parent.
function makeChain(depth, read) {
	var parent = makeNode("div");
	var idx, ancestor;
	function defineParent(node, value) {
		Object.defineProperty(node, "parent", {
			get: function() {
				read();
				return value;
			}
		});
	}
	for (idx = 0; idx < depth; idx++) {
		ancestor = parent;
		parent = makeNode("div", ancestor);
		ancestor.children.push(parent);
		if (read) {
			defineParent(parent, ancestor);
		}
	}
	return parent;
}

function appendLeaves(parent, count) {
	var idx;
	for (idx = 0; idx < count; idx++) {
		parent.children.push(makeNode("p", parent));
	}
	return parent.children;
}

describe("helpers", function() {
	describe("removeSubsets", function() {
		var removeSubsets = helpers.removeSubsets;
		var dom = makeDom("<div><p><span></span></p><p></p></div>")[0];

		it("does not repeatedly walk shared ancestors", function() {
			var parent = makeNode("div");
			var reads = 0;
			var depth, ancestor, leaves = [];
			function defineParent(node, value) {
				Object.defineProperty(node, "parent", {
					get: function() {
						reads++;
						return value;
					}
				});
			}
			for (depth = 0; depth < 1000; depth++) {
				ancestor = parent;
				parent = makeNode("div");
				defineParent(parent, ancestor);
			}
			for (depth = 0; depth < 1000; depth++) {
				leaves.push(makeNode("p", parent));
			}
			assert.deepStrictEqual(removeSubsets(leaves.slice()), leaves);
			assert.ok(reads < 3000, "ancestors read " + reads + " times");
		});

		it("handles the advisory input of many siblings below a deep chain quickly", function() {
			this.timeout(60000);
			var root = makeDom(repeat("<b>", 2000) + repeat("<i></i>", 2000))[0];
			var deepest = root, nodes, start, elapsed, matches;
			while (deepest.children.length === 1 && deepest.children[0].name === "b") {
				deepest = deepest.children[0];
			}
			nodes = deepest.children.slice();
			assert.equal(nodes.length, 2000);

			start = Date.now();
			matches = removeSubsets(nodes);
			elapsed = Date.now() - start;

			assert.equal(matches.length, 2000);
			assert.ok(elapsed < 1000, "removeSubsets took " + elapsed + "ms");
		});

		it("leaves an unchanged input untouched", function() {
			var nodes = Object.freeze([dom.children[0], dom.children[1]]);
			assert.strictEqual(removeSubsets(nodes), nodes);
		});

		it("removes identical trees", function() {
			var matches = removeSubsets([dom, dom]);
			assert.equal(matches.length, 1);
		});

		it("Removes subsets found first", function() {
			var matches = removeSubsets([dom, dom.children[0].children[0]]);
			assert.equal(matches.length, 1);
		});

		it("Removes subsets found last", function() {
			var matches = removeSubsets([dom.children[0], dom]);
			assert.equal(matches.length, 1);
		});

		it("Does not remove unique trees", function() {
			var matches = removeSubsets([dom.children[0], dom.children[1]]);
			assert.equal(matches.length, 2);
		});

		it("Handles large arrays in linear time", function() {
			var divs = makeDom(repeat("<div><p></p></div>", 500));
			var ps = divs.map(function(div) { return div.children[0]; });
			var input = ps.concat(divs, divs);
			var counted = countReads(input);
			var matches = removeSubsets(counted[0]);
			var reads = counted[1]();

			assert.strictEqual(matches, counted[0]);
			assert.deepStrictEqual(input, divs);
			assert.ok(reads < 10 * 2500, "array read " + reads + " times");
		});
	});

	describe("compareDocumentPosition", function() {
		var compareDocumentPosition = helpers.compareDocumentPosition;
		var markup = "<div><p><span></span></p><a></a></div>";
		var dom = makeDom(markup)[0];
		var p = dom.children[0];
		var span = p.children[0];
		var a = dom.children[1];

		it("reports when the first node occurs before the second indirectly", function() {
			assert.equal(compareDocumentPosition(span, a), 2);
		});

		it("reports when the first node contains the second", function() {
			assert.equal(compareDocumentPosition(p, span), 10);
		});

		it("reports when the first node occurs after the second indirectly", function() {
			assert.equal(compareDocumentPosition(a, span), 4);
		});

		it("reports when the first node is contained by the second", function() {
			assert.equal(compareDocumentPosition(span, p), 20);
		});

		it("reports when the nodes belong to separate documents", function() {
			var other = makeDom(markup)[0].children[0].children[0];

			assert.equal(compareDocumentPosition(span, other), 1);
		});

		it("reports when the nodes are identical", function() {
			assert.equal(compareDocumentPosition(span, span), 0);
		});

		it("reports the order of siblings below a deep chain of ancestors", function() {
			var depth = 2000;
			var parent = makeDom(repeat("<div>", depth) + "<p></p><a></a>")[0];
			while (parent.children[0].name === "div") {
				parent = parent.children[0];
			}

			assert.equal(compareDocumentPosition(parent.children[1], parent.children[0]), 4);
		});

		it("compares nodes below a very deep chain of ancestors in linear time", function() {
			this.timeout(60000);
			var leaves = appendLeaves(makeChain(100000), 2);
			var start = Date.now(), following, preceding, elapsed;

			following = compareDocumentPosition(leaves[1], leaves[0]);
			preceding = compareDocumentPosition(leaves[0], leaves[1]);
			elapsed = Date.now() - start;

			assert.equal(following, 4);
			assert.equal(preceding, 2);
			assert.ok(elapsed < 1000, "compareDocumentPosition took " + elapsed + "ms");
		});
	});

	describe("uniqueSort", function() {
		var uniqueSort = helpers.uniqueSort;
		var dom, p, span, a;

		beforeEach(function() {
			dom = makeDom("<div><p><span></span></p><a></a></div>")[0];
			p = dom.children[0];
			span = p.children[0];
			a = dom.children[1];
		});

		it("leaves unique elements untouched", function() {
			assert.deepEqual(uniqueSort([p, a]), [p, a]);
		});

		it("removes duplicate elements", function() {
			assert.deepEqual(uniqueSort([p, a, p]), [p, a]);
		});

		it("sorts nodes in document order", function() {
			assert.deepEqual(uniqueSort([a, dom, span, p]), [dom, p, span, a]);
		});

		it("skips holes in sparse arrays", function() {
			var nodes = [];
			nodes[0] = makeNode("p");
			nodes[2] = makeNode("p");
			assert.equal(uniqueSort(nodes).length, 2);
		});

		it("removes duplicates from large arrays in linear time", function() {
			var detached = [], idx;
			for (idx = 0; idx < 1000; idx++) {
				detached.push(makeNode("p"));
			}
			var input = detached.concat(detached.slice().reverse());
			var counted = countReads(input);
			var sorted = uniqueSort(counted[0]);
			var reads = counted[1]();

			assert.equal(sorted.length, detached.length);
			assert.equal(input.length, 2 * detached.length);
			assert.ok(reads < 10 * 2000, "array read " + reads + " times");
		});

		it("sorts many nodes of every type into document order", function() {
			var markup = "", idx, nodes;
			for (idx = 0; idx < 8; idx++) {
				markup += "<div id=" + idx + "><p>" + idx + "<!--" + idx + "--><a></a></p>" + idx + "</div>";
			}
			nodes = helpers.filter(function() { return true; }, makeDom("<main>" + markup + "</main>")[0]);
			assert.equal(nodes.length, 49);

			assert.deepStrictEqual(positions(uniqueSort(nodes.slice().reverse()), nodes), range(0, 49));
		});

		it("sorts many nodes of separate trees as comparing them does", function() {
			function all() { return true; }
			var first = helpers.filter(all, makeDom("<div>" + repeat("<p></p>", 20) + "</div>")[0]);
			var second = helpers.filter(all, makeDom("<div>" + repeat("<b></b>", 20) + "</div>")[0]);
			var nodes = [], idx;
			for (idx = 0; idx < first.length; idx++) {
				nodes.push(first[idx], second[idx]);
			}
			// Nodes of separate trees compare as equal; the sort is not stable on
			// every Node version, so only the comparisons decide their order.
			assert.deepStrictEqual(positions(uniqueSort(nodes), nodes), positions(compareSort(nodes), nodes));

			// Top-level nodes are trees of their own.
			nodes = helpers.filter(all, makeDom(repeat("<p><b></b></p>", 20))).reverse();
			assert.deepStrictEqual(positions(uniqueSort(nodes), nodes), positions(compareSort(nodes), nodes));
		});

		it("sorts many nodes when their parent no longer lists the last", function() {
			var root = makeDom("<div>" + repeat("<p></p>", 32) + "</div>")[0];
			var nodes = root.children.slice();
			root.children = nodes.slice(0, -1);

			// `compareDocumentPosition` puts the node its parent does not list first.
			assert.deepStrictEqual(positions(uniqueSort(nodes), nodes), [31].concat(range(0, 31)));
		});

		it("sorts many nodes when a node no longer lists its only child", function() {
			var root = makeDom("<div>" + repeat("<p></p>", 30) + "<section><b></b></section></div>")[0];
			var section = root.children[30];
			var nodes = root.children.concat(section.children);
			var order;
			section.children = [];

			// `compareDocumentPosition` puts the section and its unlisted child
			// each before the other, so only the comparisons decide their order.
			order = positions(uniqueSort(nodes), nodes);
			assert.deepStrictEqual(order.slice(0, 30), range(0, 30));
			assert.deepStrictEqual(order.slice(30).sort(), [30, 31]);
			assert.deepStrictEqual(order, positions(compareSort(nodes), nodes));
		});

		it("sorts many nodes when their parent lists one twice at the end and not the last", function() {
			var root = makeDom("<div>" + repeat("<p></p>", 32) + "</div>")[0];
			var nodes = root.children.slice();
			// Cheerio's `replaceWith` of a node with itself and `append` of a node twice leave this list.
			root.children = nodes.slice(2, 31).concat([nodes[0], nodes[1], nodes[1]]);

			// Every node is kept once, in the order `compareDocumentPosition` gives.
			assert.deepStrictEqual(positions(uniqueSort(nodes), nodes), [31].concat(range(2, 31), [0, 1]));
		});

		it("sorts many nodes when their parent lists one that names no parent", function() {
			var root = makeDom("<div>" + repeat("<p></p>", 32) + "</div>")[0];
			var nodes = root.children.slice();
			var reversed, order;
			// The parent still lists the node, which no longer names a parent.
			nodes[0].parent = null;
			reversed = nodes.slice().reverse();

			// The detached node compares as equal to all others, so only the
			// comparisons decide the order.
			order = positions(uniqueSort(reversed), nodes);
			assert.deepStrictEqual(order.slice().sort(function(a, b) { return a - b; }), range(0, 32));
			assert.deepStrictEqual(order, positions(compareSort(reversed), nodes));
		});

		it("sorts many nodes when a node lists its ancestor as a child", function() {
			var main = makeDom("<main>" + repeat("<p></p>", 29) + "<r><s><i></i></s></r></main>")[0];
			var r = main.children[29];
			var s = r.children[0];
			var expected = main.children.slice(0, 29).concat([r, s], s.children);
			// Cheerio's `$(s).append([r, r])` leaves `r` with its parent and `s` listing it.
			var children = s.children.concat([r]);
			var reads = 0;
			Object.defineProperty(s, "children", {
				get: function() {
					if (++reads > 100) {
						throw new Error("Too many reads");
					}
					return children;
				}
			});

			assert.deepStrictEqual(positions(uniqueSort([r, s, children[0]].concat(expected)), expected), range(0, 32));
			assert.ok(reads < 10, "children read " + reads + " times");
		});

		it("sorts siblings in linear time", function() {
			var root = makeDom("<div>" + repeat("<p></p>", 1000) + "</div>")[0];
			var counted = countReads(root.children);
			root.children = counted[0];

			assert.equal(uniqueSort(counted[0]).length, 1000);
			assert.ok(counted[1]() < 10 * 1000, "array read " + counted[1]() + " times");
		});

		[1000, 2000, 4000].forEach(function(width) {
			it("reads only the first children of a parent with " + width + " to sort them", function() {
				var root = makeDom("<div>" + repeat("<p></p>", width) + "</div>")[0];
				var nodes = root.children.slice(0, 32);
				var counted = countReads(root.children);
				root.children = counted[0];

				assert.deepStrictEqual(positions(uniqueSort(nodes), nodes), range(0, 32));
				assert.ok(counted[1]() < 100, "array read " + counted[1]() + " times");
			});
		});

		it("does not repeatedly walk shared ancestors", function() {
			var reads = 0;
			var leaves = appendLeaves(makeChain(1000, function() { reads++; }), 1000);

			assert.deepStrictEqual(positions(uniqueSort(leaves), leaves), range(0, 1000));
			// Only the first leaf climbs the chain, reading each of its 1000 links once.
			assert.equal(reads, 1000);
		});

		it("sorts the advisory input of many siblings below a very deep chain in linear time", function() {
			this.timeout(60000);
			var depth = 100000, reads = 0, idx, sorted;
			var leaves = appendLeaves(makeChain(depth, function() {
				if (++reads > 2 * depth) {
					throw new Error("Too many reads");
				}
			}), 2000);

			sorted = uniqueSort(leaves.slice().reverse());
			assert.equal(sorted.length, leaves.length);
			for (idx = 0; idx < leaves.length; idx++) {
				assert.ok(sorted[idx] === leaves[idx], "unexpected node at " + idx);
			}
			assert.equal(reads, depth);
		});
	});
});
