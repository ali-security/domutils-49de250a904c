/* globals Set, Map */
// removeSubsets
// Given an array of nodes, remove any member that is contained by another.
exports.removeSubsets = function(nodes) {
	// Membership is tested with a Set and ancestor chains that were already
	// walked are cached, instead of scanning the array for every ancestor of
	// every node (which was O(n^2 * depth)).
	var members = new Set(), known = new Map(), seen = new Set();
	var length = nodes.length, kept = 0, idx, node, ancestor, walked, contained;

	for (idx = 0; idx < length; idx++) {
		members.add(nodes[idx]);
	}

	for (idx = 0; idx < length; idx++) {
		node = nodes[idx];

		// Keep only the first occurrence of each node.
		if (node != null) {
			if (seen.has(node)) {
				continue;
			}
			seen.add(node);

			// Ancestors already walked record whether they are inside a member.
			ancestor = node.parent;
			while (ancestor && !members.has(ancestor) && !known.has(ancestor)) {
				ancestor = ancestor.parent;
			}
			contained = !!ancestor &&
				(members.has(ancestor) || known.get(ancestor) === true);
			for (walked = node.parent; walked && walked !== ancestor; walked = walked.parent) {
				known.set(walked, contained);
			}
			if (contained) {
				continue;
			}
		}

		// Only write when the slot changes, so an unchanged input is never written to.
		if (nodes[kept] !== node) {
			nodes[kept] = node;
		}
		kept++;
	}

	if (kept !== nodes.length) {
		nodes.length = kept;
	}
	return nodes;
};

// Source: http://dom.spec.whatwg.org/#dom-node-comparedocumentposition
var POSITION = {
	DISCONNECTED: 1,
	PRECEDING: 2,
	FOLLOWING: 4,
	CONTAINS: 8,
	CONTAINED_BY: 16
};

// Compare the position of one node against another node in any other document.
// The return value is a bitmask with the following values:
//
// document order:
// > There is an ordering, document order, defined on all the nodes in the
// > document corresponding to the order in which the first character of the
// > XML representation of each node occurs in the XML representation of the
// > document after expansion of general entities. Thus, the document element
// > node will be the first node. Element nodes occur before their children.
// > Thus, document order orders element nodes in order of the occurrence of
// > their start-tag in the XML (after expansion of entities). The attribute
// > nodes of an element occur after the element and before its children. The
// > relative order of attribute nodes is implementation-dependent./
// Source:
// http://www.w3.org/TR/DOM-Level-3-Core/glossary.html#dt-document-order
//
// @argument {Node} nodaA The first node to use in the comparison
// @argument {Node} nodeB The second node to use in the comparison
//
// @return {Number} A bitmask describing the input nodes' relative position.
//         See http://dom.spec.whatwg.org/#dom-node-comparedocumentposition for
//         a description of these values.
var comparePos = exports.compareDocumentPosition = function(nodeA, nodeB) {
	var aParents = [];
	var bParents = [];
	var current, sharedParent, siblings, aSibling, bSibling, aIdx, bIdx;

	if (nodeA === nodeB) {
		return 0;
	}

	current = nodeA;
	while (current) {
		aParents.push(current);
		current = current.parent;
	}
	current = nodeB;
	while (current) {
		bParents.push(current);
		current = current.parent;
	}

	// The chains run from the node to its root; compare them from the root end.
	aIdx = aParents.length - 1;
	bIdx = bParents.length - 1;
	while (aIdx >= 0 && bIdx >= 0 && aParents[aIdx] === bParents[bIdx]) {
		aIdx--;
		bIdx--;
	}

	if (aIdx === aParents.length - 1) {
		return POSITION.DISCONNECTED;
	}

	sharedParent = aParents[aIdx + 1];
	siblings = sharedParent.children;
	aSibling = aParents[aIdx];
	bSibling = bParents[bIdx];

	if (siblings.indexOf(aSibling) > siblings.indexOf(bSibling)) {
		if (sharedParent === nodeB) {
			return POSITION.FOLLOWING | POSITION.CONTAINED_BY;
		}
		return POSITION.FOLLOWING;
	} else {
		if (sharedParent === nodeA) {
			return POSITION.PRECEDING | POSITION.CONTAINS;
		}
		return POSITION.PRECEDING;
	}
};

// Sort unique nodes by walking their ancestors' children once in document
// order, instead of comparing their ancestor chains and sibling positions on
// every comparison (which took quadratic time for many siblings, or for
// siblings below a deep chain of ancestors).
//
// A node with descendants among the nodes reads all of its children; other
// ancestors read theirs only up to the last one among the nodes and their
// ancestors. The walk stops at a child found twice, under the wrong parent, or
// with a missing link, and a node left out of its parent's children is never
// found; for those, null is returned and the nodes are compared instead.
//
// @argument {Array} nodes Array of unique DOM nodes
//
// @returns {Array|null} the nodes in document order, or null
function walkDocumentOrder(nodes) {
	// Each node maps to its index. Ancestors join, mapped to their only child
	// among the nodes and their ancestors, then to minus the number of those
	// children. A node maps to itself once it has a child among them, and
	// anything found by the walk maps to null.
	var links = new Map(), rootOf = new Map();
	var roots = [], sorted = [], stack = [], found = [];
	var length = nodes.length;
	var idx, node, child, parent, known, root, next, count, children, link, start, end, swap;

	for (idx = 0; idx < length; idx++) {
		links.set(nodes[idx], idx);
	}

	climb: for (idx = 0; idx < length; idx++) {
		child = nodes[idx];
		while (true) {
			parent = child && child.parent;
			if (!parent) {
				roots.push(child);
				continue climb;
			}
			known = links.get(parent);
			if (known !== undefined) {
				if (typeof known === "number") {
					links.set(parent, known < 0 ? known - 1 : parent);
				} else if (known !== parent) {
					links.set(parent, -2);
				}
				continue climb;
			}
			links.set(parent, child);
			child = parent;
		}
	}

	// Collect the nodes in document order, one tree after the other. The stack
	// holds children still to walk, with what `links` held for them.
	walk: for (idx = 0; idx < roots.length; idx++) {
		root = node = roots[idx];
		next = links.get(root);
		while (true) {
			// An ancestor with one child among them leads straight to it.
			while (typeof next === "object" && next !== null && next !== node) {
				node = next;
				next = links.get(node);
			}
			if (next == null) {
				break walk;
			}

			if (typeof next === "number" && next < 0) {
				count = -next;
			} else {
				// With several trees, the sort below compares tree and position.
				if (roots.length > 1) {
					rootOf.set(node, root);
					links.set(node, sorted.length);
				}
				sorted.push(node);
				// The nodes are compared with their descendants through their own
				// children, so those with descendants among them read all of them.
				count = next === node ? Infinity : 0;
			}

			// Other ancestors read their children only up to the last one among
			// the nodes and their ancestors. A child found twice, or listed by a
			// parent it does not name, ends the walk with a node missing.
			children = count > 0 ? node.children : null;
			if (children) {
				start = stack.length;
				for (end = 0; count > 0 && end < children.length; end++) {
					child = children[end];
					link = links.get(child);
					if (link !== undefined) {
						if (link === null || !child || child.parent !== node) {
							break walk;
						}
						links.set(child, null);
						stack.push(child);
						found.push(link);
						count--;
					}
				}
				// The first child found is walked first.
				for (end = stack.length - 1; start < end; start++, end--) {
					swap = stack[start];
					stack[start] = stack[end];
					stack[end] = swap;
					swap = found[start];
					found[start] = found[end];
					found[end] = swap;
				}
			}

			if (stack.length === 0) {
				continue walk;
			}
			node = stack.pop();
			next = found.pop();
		}
	}

	if (sorted.length !== length) {
		return null;
	}
	if (roots.length === 1) {
		return sorted;
	}

	// Nodes in separate trees are disconnected and compare as equal.
	return nodes.sort(function(a, b) {
		return rootOf.get(a) === rootOf.get(b) ? links.get(a) - links.get(b) : 0;
	});
}

// Sort an array of nodes based on their relative position in the document and
// remove any duplicate nodes. If the array contains nodes that do not belong
// to the same document, sort order is unspecified.
//
// @argument {Array} nodes Array of DOM nodes
//
// @returns {Array} collection of unique nodes, sorted in document order
exports.uniqueSort = function(nodes) {
	// Keep the first occurrence of each node, using a Set rather than an
	// indexOf scan per element (which was O(n^2)).
	var seen = new Set(), sorted;

	nodes = nodes.filter(function(node) {
		if (seen.has(node)) {
			return false;
		}
		seen.add(node);
		return true;
	});

	// From 32 nodes on, they are found in one walk over their ancestors'
	// children instead of being compared. Fewer nodes keep the comparisons,
	// which are faster for them.
	if (nodes.length >= 32) {
		sorted = walkDocumentOrder(nodes);
		if (sorted) {
			return sorted;
		}
	}

	nodes.sort(function(a, b) {
		var relative = comparePos(a, b);
		if (relative & POSITION.PRECEDING) {
			return -1;
		} else if (relative & POSITION.FOLLOWING) {
			return 1;
		}
		return 0;
	});

	return nodes;
};
