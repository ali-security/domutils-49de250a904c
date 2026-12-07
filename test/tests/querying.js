var makeDom = require("../utils").makeDom;
var DomUtils = require("../..");
var assert = require("assert");

function deepDom(depth) {
  return makeDom(new Array(depth + 1).join("<div>") + "<p></p>");
}

describe("querying", function() {
  describe("findOne", function() {
    var findOne = DomUtils.findOne;

    it("searches deeply nested nodes without overflowing", function() {
      var nodes = deepDom(20000);
      assert.strictEqual(
        findOne(function() {
          return false;
        }, nodes),
        null
      );
      var visited = 0;
      var found = findOne(function(node) {
        visited++;
        return node.name === "p";
      }, nodes);
      assert.ok(found);
      assert.equal(found.name, "p");
      assert.equal(visited, 20001);
    });

    it("finds the first match in document order", function() {
      var nodes = makeDom("<a><b id=1></b></a><b id=2></b>");
      var found = findOne(function(element) {
        return element.name === "b";
      }, nodes);
      assert.equal(found.attribs.id, "1");
    });

    it("returns null when nothing matches", function() {
      var nodes = makeDom("<a><b></b>text</a>");
      assert.strictEqual(
        findOne(function(element) {
          return element.name === "i";
        }, nodes),
        null
      );
    });
  });

  describe("existsOne", function() {
    var existsOne = DomUtils.existsOne;

    it("searches deeply nested nodes without overflowing", function() {
      var nodes = deepDom(20000);
      assert.strictEqual(
        existsOne(function() {
          return false;
        }, nodes),
        false
      );
      var visited = 0;
      var isFound = existsOne(function(node) {
        visited++;
        return node.name === "p";
      }, nodes);
      assert.strictEqual(isFound, true);
      assert.equal(visited, 20001);
    });

    it("visits a sibling that the callback appends", function() {
      var nodes = makeDom("<a></a>");
      var appended = makeDom("<b></b>")[0];
      var isFound = existsOne(function(element) {
        if (element.name === "a") nodes.push(appended);
        return element.name === "b";
      }, nodes);
      assert.strictEqual(isFound, true);
    });

    it("throws on a hole before a match", function() {
      var match = makeDom("<b></b>")[0];
      var nodes = [];
      nodes[1] = match;
      assert.throws(function() {
        existsOne(function() {
          return true;
        }, nodes);
      }, TypeError);
    });
  });
});
