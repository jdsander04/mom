export interface CartItem {
  id: number;
  name: string;
  quantity: number;
  unit: string;
  recipe_ingredient_id?: number;
}

export interface CartRecipe {
  recipe_id: number;
  name: string;
  serving_size: number;
  ingredients: CartItem[];
}

export interface Cart {
  recipes: CartRecipe[];
}

export interface ShoppingItem {
  name: string;
  quantity: number;
  unit: string;
  aisle: string;
  checked: boolean;
  item_ids: number[];
  walmart_id?: string | null;
}

export interface ShoppingList {
  items: ShoppingItem[];
  in_pantry: ShoppingItem[];
}

export interface PantryItem {
  id: number;
  name: string;
}
