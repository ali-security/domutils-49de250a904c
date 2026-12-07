var makeDom = require("../utils").makeDom;
var DomUtils = require("../..");
var assert = require("assert");

describe("stringify", function() {
  describe("getText", function() {
    var getText = DomUtils.getText;

    it("Handles deeply nested nodes", function() {
      var deeplyNested = makeDom(
        new Array(20001).join("<div>") + "a<br><!-- b --><script>c</script>"
      );
      assert.equal(getText(deeplyNested), "a\nc");
    });

    it("Skips nodes appended while the text is read", function() {
      var text = { type: "text" };
      var bold = { type: "tag", name: "b", attribs: {}, children: [text] };
      var paragraph = {
        type: "tag",
        name: "p",
        attribs: {},
        children: [bold, { type: "text", data: "C" }]
      };
      Object.defineProperty(text, "data", {
        get: function() {
          bold.children.push({ type: "text", data: "B" });
          paragraph.children.push({ type: "text", data: "D" });
          return "A";
        }
      });
      assert.equal(getText(paragraph), "AC");
    });

    [
      ["at the start", "", ""],
      ["after earlier text", "<p>before</p>", "before"]
    ].forEach(function(testCase) {
      var before = testCase[1];
      var expected = testCase[2];

      it("Joins the text of a wide child list " + testCase[0], function() {
        var items = [];
        for (var index = 0; index < 1100; index++) items.push(index);
        var dom = makeDom(
          before +
            "<div>" +
            items.map(function(item) {
              return "<b>" + item + "</b>";
            }).join("") +
            "</div>"
        );
        var nodes = before ? dom : dom[0];
        assert.equal(getText(nodes), expected + items.join(""));
      });
    });
  });
});
