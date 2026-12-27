import { Box, Typography } from '@mui/material';
import { Restaurant } from '@mui/icons-material';

export interface Nutrition {
  calories?: number;
  fat?: number;
  cholesterol?: number;
  sodium?: number;
  carbs?: number;
  protein?: number;
  fiber?: number;
  sugar?: number;
  saturatedFat?: number;
  unsaturatedFat?: number;
}

interface Props {
  imageUrl?: string;
  nutrition?: Nutrition;
  ingredients?: Array<{ name: string; quantity: number; unit: string; original_text?: string }> | string[];
  instructions?: string[];
}

const NUTRITION_ROWS: Array<[keyof Nutrition, string]> = [
  ['calories', ' calories'],
  ['fat', 'g fat'],
  ['saturatedFat', 'g saturated fat'],
  ['unsaturatedFat', 'g unsaturated fat'],
  ['cholesterol', 'mg cholesterol'],
  ['sodium', 'mg sodium'],
  ['carbs', 'g carbohydrate'],
  ['fiber', 'g fiber'],
  ['sugar', 'g sugar'],
  ['protein', 'g protein'],
];

const RecipeDetails = ({ imageUrl, nutrition, ingredients = [], instructions = [] }: Props) => {
  const rows = NUTRITION_ROWS.filter(([key]) => (nutrition?.[key] ?? 0) > 0);

  return (
    <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 3 }}>
      <Box sx={{ width: { xs: '100%', md: 220 }, flexShrink: 0 }}>
        {imageUrl ? (
          <Box component="img" src={imageUrl} alt="" sx={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 1, display: 'block' }} />
        ) : (
          <Box sx={{ height: 120, borderRadius: 1, bgcolor: 'action.hover', color: 'text.disabled', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Restaurant />
          </Box>
        )}
        {rows.length > 0 && (
          <Box sx={{ mt: 2, color: 'text.secondary', typography: 'body2' }}>
            <Typography variant="subtitle2" color="text.primary">1 serving</Typography>
            {rows.map(([key, suffix]) => (
              <div key={key}>{Math.round(nutrition?.[key] ?? 0)}{suffix}</div>
            ))}
          </Box>
        )}
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '2fr 3fr' }, gap: 3, alignContent: 'start', overflowWrap: 'anywhere', '& ul, & ol': { m: 0, pl: 2.5 }, '& li': { mb: 1, typography: 'body2' } }}>
        <div>
          <Typography variant="h4" sx={{ mb: 1 }}>Ingredients</Typography>
          {ingredients.length === 0 ? (
            <Typography variant="body2" color="text.secondary">No ingredients.</Typography>
          ) : (
            <ul>
              {ingredients.map((ing, i) => (
                <li key={i}>{typeof ing === 'string' ? ing : ing.original_text || `${ing.quantity} ${ing.unit} ${ing.name}`}</li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <Typography variant="h4" sx={{ mb: 1 }}>Directions</Typography>
          {instructions.length === 0 ? (
            <Typography variant="body2" color="text.secondary">No directions.</Typography>
          ) : (
            <ol>
              {instructions.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          )}
        </div>
      </Box>
    </Box>
  );
};

export default RecipeDetails;
