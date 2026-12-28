import type { Recipe, RecipeListResponse, CreateRecipeRequest } from '../types/recipe';
import type { Cart } from '../types/cart';
import type { APIError } from '../utils/errorHandler';

const API_BASE_URL = '/api';

/** Fired on window when an API call is rejected with 401; AuthContext logs the user out. */
export const UNAUTHORIZED_EVENT = 'auth:unauthorized';

// Wraps fetch globally so that components calling fetch() directly are covered too.
// /api/auth/ is excluded: a 401 there is a bad password or an already-dead token.
const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const response = await nativeFetch(input, init);
  if (response.status === 401 && typeof input === 'string' && input.startsWith(`${API_BASE_URL}/`) && !input.startsWith(`${API_BASE_URL}/auth/`)) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  return response;
};

interface PostResponse {
  success?: boolean;
  redirect_url?: string;
  [key: string]: unknown;
}

interface TrendingRecipe extends Partial<Recipe> {
  title?: string;
  servings?: number;
  created_at?: string;
  normalized_recipe?: Partial<Recipe>;
}

async function toError(response: Response): Promise<APIError> {
  let code = 'UNKNOWN_ERROR';
  let message = `Request failed with status ${response.status}`;
  let details = response.statusText || 'Unknown error occurred';
  let fieldErrors: Record<string, string[]> = {};

  try {
    const data = await response.json();
    // Structured errors carry a code in `error`; legacy ones only a message.
    if (data.error) {
      code = data.error;
      fieldErrors = data.field_errors || {};
    }
    message = data.message || message;
    details = data.details || details;
  } catch {
    // Not JSON: keep the status text.
  }

  return Object.assign(new Error(message), { code, details, fieldErrors, status: response.status });
}

/** Sends an authenticated request. FormData bodies go as-is; anything else as JSON. */
async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = localStorage.getItem('token');
  const isForm = body instanceof FormData;
  const headers: Record<string, string> = {};
  // For FormData the browser must set Content-Type itself (multipart boundary).
  if (!isForm) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await toError(response);

  const text = await response.text();
  return text ? JSON.parse(text) : ({} as T);
}

function fileForm(file: File, fields: Record<string, string> = {}): FormData {
  const formData = new FormData();
  Object.entries(fields).forEach(([key, value]) => formData.append(key, value));
  formData.append('file', file);
  return formData;
}

class ApiService {
  // Recipe endpoints
  getRecipes(): Promise<RecipeListResponse> {
    return request('/recipes/');
  }

  getRecipe(id: number): Promise<Recipe> {
    return request(`/recipes/${id}/`);
  }

  createRecipe(recipeData: CreateRecipeRequest): Promise<Recipe> {
    return request('/recipes/', 'POST', recipeData);
  }

  createRecipeFromImage(file: File): Promise<Recipe> {
    return request('/recipes/', 'POST', fileForm(file, { recipe_source: 'file' }));
  }

  updateRecipe(id: number, recipeData: Partial<Recipe>): Promise<{ message: string }> {
    return request(`/recipes/${id}/`, 'PATCH', recipeData);
  }

  async deleteRecipe(id: number): Promise<void> {
    await request(`/recipes/${id}/`, 'DELETE');
  }

  copyRecipe(id: number): Promise<{ id: number; name: string; message: string }> {
    return request(`/recipes/${id}/copy/`, 'POST');
  }

  async searchRecipes(query: string, limit: number = 50, fuzziness: number = 2): Promise<Recipe[]> {
    const { results } = await request<{ results: Recipe[] }>(
      `/recipes/search/?q=${encodeURIComponent(query)}&limit=${limit}&fuzziness=${fuzziness}`,
    );
    return results;
  }

  // Get globally popular recipes from the server, with full details for each
  async getPopularRecipes(limit: number = 6): Promise<Recipe[]> {
    const { results } = await request<{ results: Recipe[] }>(`/recipes/popular/?limit=${limit}`);
    return Promise.all(results.map((recipe) => this.getRecipe(recipe.id)));
  }

  // Get trending recipes from Spoonacular
  async getTrendingRecipes(): Promise<Recipe[]> {
    try {
      const result = await request<{ recipes: TrendingRecipe[] }>('/recipes/trending/');
      return result.recipes.map((trending) => {
        const normalized: Partial<Recipe> = trending.normalized_recipe || trending;
        return {
          id: (normalized.id || trending.id) as number,
          name: (normalized.name || trending.title) as string,
          description: normalized.description || trending.description || '',
          image_url: normalized.image_url || trending.image_url,
          source_url: normalized.source_url || trending.source_url,
          serves: normalized.serves || trending.servings,
          ingredients: normalized.ingredients || [],
          steps: normalized.steps || [],
          nutrients: normalized.nutrients || [],
          date_added: normalized.date_added || trending.created_at,
          times_made: normalized.times_made || 0,
          favorite: normalized.favorite || false,
          user_id: normalized.user_id || undefined,
          ready_in_minutes: normalized.ready_in_minutes || trending.ready_in_minutes,
          is_trending: true,
        };
      });
    } catch (error) {
      // The backend returns 404 when no trending data is available yet.
      if ((error as APIError).status === 404) return [];
      throw error;
    }
  }

  // Five newest recipes. The list endpoint has no dates, so every recipe must be fetched.
  async getRecentRecipes(): Promise<Recipe[]> {
    const { recipes } = await this.getRecipes();
    const all = await Promise.all(recipes.map((recipe) => this.getRecipe(recipe.id)));
    return all
      .sort((a, b) => new Date(b.date_added || 0).getTime() - new Date(a.date_added || 0).getTime())
      .slice(0, 5);
  }

  // Cart endpoints
  getCart(): Promise<Cart> {
    return request('/cart/');
  }

  async addRecipeToCart(recipeId: number, servingSize: number = 1): Promise<void> {
    await request('/cart/recipes/', 'POST', { recipe_id: recipeId, serving_size: servingSize });
  }

  async updateRecipeServingSize(recipeId: number, servingSize: number): Promise<void> {
    await request('/cart/recipes/', 'PATCH', { recipe_id: recipeId, serving_size: servingSize });
  }

  async removeRecipeFromCart(recipeId: number): Promise<void> {
    await request('/cart/recipes/', 'DELETE', { recipe_id: recipeId });
  }

  async updateItemQuantity(itemId: number, quantity: number): Promise<void> {
    await request('/cart/items/', 'PATCH', { item_id: itemId, quantity });
  }

  async removeItemFromCart(itemId: number): Promise<void> {
    await request('/cart/items/', 'DELETE', { item_id: itemId });
  }

  async addItemToCart(recipeId: number, ingredientId: number, quantity: number): Promise<void> {
    await request('/cart/items/', 'POST', { recipe_id: recipeId, ingredient_id: ingredientId, quantity });
  }

  async get<T = unknown>(url: string): Promise<{ data: T }> {
    return { data: await request<T>(url) };
  }

  async post<T = PostResponse>(url: string, data?: unknown): Promise<{ data: T }> {
    return { data: await request<T>(url, 'POST', data || undefined) };
  }

  async put<T = unknown>(url: string, data: unknown): Promise<{ data: T }> {
    return { data: await request<T>(url, 'PUT', data) };
  }

  async delete<T = unknown>(url: string): Promise<{ data: T }> {
    return { data: await request<T>(url, 'DELETE') };
  }

  getOrderHistory(): Promise<Record<string, unknown>[]> {
    return request('/cart/order-history/');
  }

  // User profile image endpoints
  getProfileImageUrl(): Promise<{ url: string | null }> {
    return request('/users/me/profile-image/');
  }

  uploadProfileImage(file: File): Promise<{ url: string }> {
    return request('/users/me/profile-image/', 'PUT', fileForm(file));
  }

  // Media upload endpoint - upload image only, no recipe creation
  uploadImage(file: File): Promise<{ image_url: string }> {
    return request('/media/upload/', 'POST', fileForm(file));
  }
}

export const apiService = new ApiService();
