const test = require("node:test");
const assert = require("node:assert/strict");
const {
  deriveVariantAttributes,
  buildVariantMatrix,
  validateVariantDraft
} = require("../product-variants.js");

test("derives unique Color and Size attributes from combination rows", () => {
  const result = deriveVariantAttributes([
    { id: "v1", color: " Black ", size: "S", image_link: "/black.jpg", additional_image_link: "/b1.jpg", price: 100, sale_price: 90 },
    { id: "v2", color: "black", size: "M", image_link: "/black.jpg", additional_image_link: "/b1.jpg", price: 100, sale_price: 90 },
    { id: "v3", color: "White", size: "S", image_link: "/white.jpg", additional_image_link: null, price: 100, sale_price: 90 }
  ]);
  assert.equal(result.colors.length, 2);
  assert.equal(result.sizes.length, 2);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.colors[0].color, "Black");
  assert.equal(result.sizes[0].size, "S");
});

test("reports conflicting shared Color images and Size prices", () => {
  const result = deriveVariantAttributes([
    { id: "v1", color: "Black", size: "S", image_link: "/a.jpg", price: 100, sale_price: 90 },
    { id: "v2", color: "black", size: "M", image_link: "/b.jpg", price: 100, sale_price: 90 },
    { id: "v3", color: "White", size: "S", image_link: "/white.jpg", price: 120, sale_price: 100 },
    { id: "v4", color: "black", size: "L", image_link: "/c.jpg", price: 100, sale_price: 90 }
  ]);
  assert.equal(result.conflicts.filter(item => item.type === "color-image").length, 1);
  assert.ok(result.conflicts.some(item => item.type === "size-price"));
});

test("builds Color x Size records, preserving existing and legacy Color-only IDs", () => {
  const existingRows = [
    { id: "combo-1", color: "Black", size: "S", image_link: "/black.jpg", price: 100, sale_price: 90 },
    { id: "legacy-white", color: "White", size: null, image_link: "/white.jpg" }
  ];
  let next = 0;
  const result = buildVariantMatrix({
    colors: [{ color: "Black", image_link: "/black.jpg" }, { color: "White", image_link: "/white.jpg" }],
    sizes: [{ size: "S", price: 100, sale_price: 90 }, { size: "M", price: 110, sale_price: 100 }],
    existingRows,
    idFactory: () => "new-" + (++next)
  });
  assert.equal(result.records.length, 4);
  assert.equal(result.records.find(row => row.color === "Black" && row.size === "S").id, "combo-1");
  assert.equal(result.records.find(row => row.color === "White" && row.size === "S").id, "legacy-white");
  assert.equal(result.records.filter(row => row.color === "Black" && row.size === "M").length, 1);
  assert.equal(result.records.filter(row => row.color === "White" && row.size === "M").length, 1);
  assert.equal(new Set(result.records.map(row => row.id)).size, 4);
});

test("rejects empty attributes and duplicate normalized Color or Size values", () => {
  assert.match(validateVariantDraft([], [{ size: "S" }]).error, /Color/);
  assert.match(validateVariantDraft([{ color: "Black" }], []).error, /Size/);
  assert.match(validateVariantDraft([{ color: "Black" }, { color: " black " }], [{ size: "S" }]).error, /Color/);
  assert.match(validateVariantDraft([{ color: "Black" }], [{ size: "S" }, { size: " s " }]).error, /Size/);
});

test("preserves combination IDs when Color or Size labels are renamed", () => {
  const existingRows = [
    { id: "combo-1", color: "Black", size: "S", image_link: "/black.jpg", price: 100, sale_price: 90 },
    { id: "combo-2", color: "Black", size: "M", image_link: "/black.jpg", price: 110, sale_price: 100 }
  ];
  const derived = deriveVariantAttributes(existingRows);
  const colors = derived.colors.map(item => ({ ...item, color: "Charcoal" }));
  const sizes = derived.sizes.map(item => ({ ...item, size: item.size === "S" ? "Small" : "Medium" }));
  const result = buildVariantMatrix({ colors, sizes, existingRows, idFactory: () => "unexpected-new-id" });
  assert.deepEqual(result.records.map(row => row.id), ["combo-1", "combo-2"]);
  assert.equal(result.deleteIds.length, 0);
});

test("deletes only the records excluded by removed Color and Size attributes", () => {
  const existingRows = [
    { id: "black-s", color: "Black", size: "S", price: 100 },
    { id: "black-m", color: "Black", size: "M", price: 100 },
    { id: "white-s", color: "White", size: "S", price: 100 },
    { id: "white-m", color: "White", size: "M", price: 100 }
  ];
  const derived = deriveVariantAttributes(existingRows);
  const result = buildVariantMatrix({
    colors: derived.colors.filter(item => item.color === "Black"),
    sizes: derived.sizes.filter(item => item.size === "S"),
    existingRows,
    idFactory: () => "unexpected-new-id"
  });
  assert.deepEqual(result.records.map(row => row.id), ["black-s"]);
  assert.deepEqual(result.deleteIds.sort(), ["black-m", "white-m", "white-s"]);
});
