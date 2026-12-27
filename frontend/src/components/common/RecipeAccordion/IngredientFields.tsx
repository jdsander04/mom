import { Box, IconButton, MenuItem, TextField } from '@mui/material';
import { Delete } from '@mui/icons-material';
import { commonUnits, type IngredientRow } from './recipeForm';

interface Props {
  ingredient: IngredientRow;
  index: number;
  onChange: (changes: Partial<IngredientRow>) => void;
  onRemove: () => void;
}

const IngredientFields = ({ ingredient, index, onChange, onRemove }: Props) => (
  <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, flex: 1 }}>
      <TextField
        label="Quantity"
        type="number"
        value={ingredient.quantity}
        onChange={(e) => onChange({ quantity: e.target.value === '' ? '' : parseFloat(e.target.value) || '' })}
        sx={{ width: 100 }}
        slotProps={{ htmlInput: { min: 0, max: 10000, step: 0.01 } }}
      />
      {ingredient.customUnit ? (
        <TextField label="Unit" value={ingredient.unit} onChange={(e) => onChange({ unit: e.target.value })} sx={{ width: 140 }} slotProps={{ htmlInput: { maxLength: 50 } }} />
      ) : (
        <TextField
          select
          label="Unit"
          value={ingredient.unit}
          onChange={(e) => onChange(e.target.value === '__CUSTOM__' ? { unit: '', customUnit: true } : { unit: e.target.value })}
          sx={{ width: 140 }}
        >
          <MenuItem value=""><em>None</em></MenuItem>
          {commonUnits.map((unit) => <MenuItem key={unit} value={unit}>{unit}</MenuItem>)}
          <MenuItem value="__CUSTOM__"><em>Custom…</em></MenuItem>
        </TextField>
      )}
      <TextField
        label={`Ingredient ${index + 1}`}
        value={ingredient.name}
        onChange={(e) => onChange({ name: e.target.value })}
        sx={{ flex: '1 1 200px' }}
        slotProps={{ htmlInput: { maxLength: 100 } }}
      />
    </Box>
    <IconButton aria-label={`Remove ingredient ${index + 1}`} onClick={onRemove}>
      <Delete fontSize="small" />
    </IconButton>
  </Box>
);

export default IngredientFields;
