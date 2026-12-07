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
	var current, sharedParent, siblings, aSibling, bSibling, idx;

	if (nodeA === nodeB) {
		return 0;
	}

	current = nodeA;
	while (current) {
		aParents.unshift(current);
		current = current.parent;
	}
	current = nodeB;
	while (current) {
		bParents.unshift(current);
		current = current.parent;
	}

	idx = 0;
	while (aParents[idx] === bParents[idx]) {
		idx++;
	}

	if (idx === 0) {
		return POSITION.DISCONNECTED;
	}

	sharedParent = aParents[idx - 1];
	siblings = sharedParent.children;
	aSibling = aParents[idx];
	bSibling = bParents[idx];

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
	var seen = new Set();

	nodes = nodes.filter(function(node) {
		if (seen.has(node)) {
			return false;
		}
		seen.add(node);
		return true;
	});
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
