import test from "node:test";
import assert from "node:assert/strict";
import { pickDefaultCategoryId, suggestCategoryId } from "../lib/category-matcher.mjs";

const SAMPLE_CATEGORIES = [
  { id: "c-dapur", name: "Barangan Dapur" },
  { id: "c-gajet", name: "Gajet & Elektronik" },
  { id: "c-kucing", name: "Barang Kucing" },
  { id: "c-makan", name: "Makan Luar" },
  { id: "c-transport", name: "Pengangkutan" },
  { id: "c-umum", name: "Umum" },
];

test("pickDefaultCategoryId always defaults to Umum when available", () => {
  assert.equal(pickDefaultCategoryId(SAMPLE_CATEGORIES), "c-umum");
  assert.equal(
    pickDefaultCategoryId([{ id: "c-1", name: "Makan Luar" }]),
    "c-1",
  );
  assert.equal(pickDefaultCategoryId([]), "");
});

test("suggestCategoryId detects Malaysian everyday expenses from keywords", () => {
  const ayam = suggestCategoryId({ description: "Ayam Gunting", categories: SAMPLE_CATEGORIES });
  assert.equal(ayam?.categoryId, "c-makan");
  assert.equal(ayam?.source, "keyword");

  const petrol = suggestCategoryId({ description: "Petronas Setel RON95", categories: SAMPLE_CATEGORIES });
  assert.equal(petrol?.categoryId, "c-transport");

  const dapur = suggestCategoryId({ description: "99 Speedmart Kluang", categories: SAMPLE_CATEGORIES });
  assert.equal(dapur?.categoryId, "c-dapur");

  const kucing = suggestCategoryId({ description: "Pasir Kucing 10L", categories: SAMPLE_CATEGORIES });
  assert.equal(kucing?.categoryId, "c-kucing");

  const unknown = suggestCategoryId({ description: "Bayaran random xyz", categories: SAMPLE_CATEGORIES });
  assert.equal(unknown, null);
});

test("suggestCategoryId prioritizes household history over generic keywords and skips Umum", () => {
  const learned = suggestCategoryId({
    description: "Kedai Kak Ani",
    categories: SAMPLE_CATEGORIES,
    historyHints: [
      { description: "Kedai Kak Ani", categoryId: "c-umum" },
      { description: "Kedai Kak Ani pagi", categoryId: "c-makan" },
    ],
  });
  assert.equal(learned?.categoryId, "c-makan");
  assert.equal(learned?.source, "history");
});
