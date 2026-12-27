import { useState } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, useMediaQuery, useTheme } from '@mui/material';
import { apiService } from '../../../services/api';
import type { Recipe } from '../../../types/recipe';
import { useNotify } from '../notify';
import EditableRecipeDetails from './EditableRecipeDetails';
import { toFormValue, toPayload } from './recipeForm';

interface Props {
  /** Omit to create a new recipe. */
  recipe?: Recipe;
  tagOptions: string[];
  onClose: () => void;
  onSaved: () => void;
}

/** Mounted only while open, so the form starts fresh each time. */
const RecipeFormDialog = ({ recipe, tagOptions, onClose, onSaved }: Props) => {
  const [value, setValue] = useState(() => toFormValue(recipe));
  const [saving, setSaving] = useState(false);
  const notify = useNotify();
  const fullScreen = useMediaQuery(useTheme().breakpoints.down('sm'));

  const save = async () => {
    if (!value.name.trim() || saving) return;
    setSaving(true);
    try {
      if (recipe) await apiService.updateRecipe(recipe.id, toPayload(value));
      else await apiService.createRecipe({ recipe_source: 'explicit', ...toPayload(value) });
      notify('Recipe saved', 'success');
      onSaved();
      onClose();
    } catch (error) {
      console.error('Failed to save recipe:', error);
      notify(error instanceof Error ? error.message : 'Could not save the recipe', 'error');
      setSaving(false);
    }
  };

  return (
    // A stray backdrop click must not discard edits
    <Dialog open onClose={(_, reason) => reason !== 'backdropClick' && onClose()} maxWidth="md" fullWidth fullScreen={fullScreen}>
      <DialogTitle>{recipe ? 'Edit recipe' : 'New recipe'}</DialogTitle>
      <DialogContent dividers>
        <EditableRecipeDetails value={value} onChange={setValue} tagOptions={tagOptions} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!value.name.trim() || saving}>
          {saving ? 'Saving…' : 'Save recipe'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default RecipeFormDialog;
