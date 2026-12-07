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
	});
});
