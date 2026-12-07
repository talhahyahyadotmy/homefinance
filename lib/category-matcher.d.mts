export type CategoryLike = {
  id: string;
  name: string;
};

export type CategoryHistoryHint = {
  description: string;
  categoryId: string;
};

export type CategorySuggestion = {
  categoryId: string;
  categoryName: string;
  source: "history" | "keyword";
};

export function pickDefaultCategoryId(categories: readonly CategoryLike[]): string;

export function suggestCategoryId(params: {
  description: string;
  categories: readonly CategoryLike[];
  historyHints?: readonly CategoryHistoryHint[];
}): CategorySuggestion | null;
