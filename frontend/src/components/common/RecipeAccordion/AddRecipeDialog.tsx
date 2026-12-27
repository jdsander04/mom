import { useEffect, useRef, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, TextField } from '@mui/material';
import { Edit, Upload } from '@mui/icons-material';
import { apiService } from '../../../services/api';
import type { Recipe } from '../../../types/recipe';
import { useNotify } from '../notify';
import { isWebUrl } from './recipeUtils';

interface Props {
  open: boolean;
  onClose: () => void;
  onCustom: () => void;
  onAdded: () => void;
}

const POLL_MS = 2000;
const POLL_LIMIT_MS = 20000;

/** Stays mounted while closed so it can keep polling a recipe that is still being read. */
const AddRecipeDialog = ({ open, onClose, onCustom, onAdded }: Props) => {
  const [url, setUrl] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const timers = useRef(new Set<ReturnType<typeof setInterval>>());
  const notify = useNotify();

  useEffect(() => {
    const active = timers.current;
    return () => active.forEach(clearInterval);
  }, []);

  // A placeholder is filled in by a background task, and deleted if the source is not a recipe
  const watchProcessing = (id: number, failure: string) => {
    const startedAt = Date.now();
    const stop = () => {
      clearInterval(timer);
      timers.current.delete(timer);
    };
    const timer = setInterval(async () => {
      try {
        const recipe = await apiService.getRecipe(id);
        if (recipe.name && !recipe.name.toLowerCase().includes('processing')) {
          stop();
          onAdded();
          return;
        }
      } catch {
        stop();
        notify(failure, 'error');
        onAdded();
        return;
      }
      if (Date.now() - startedAt > POLL_LIMIT_MS) stop();
    }, POLL_MS);
    timers.current.add(timer);
  };

  const close = () => {
    setUrl('');
    setImage(null);
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const link = url.trim();
    if ((!image && !link) || submitting) return;
    if (!image && !isWebUrl(link)) {
      notify('Please enter a valid http(s) link.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const created: Recipe = image
        ? await apiService.createRecipeFromImage(image)
        : await apiService.createRecipe({ recipe_source: 'url', url: link });
      close();
      onAdded();
      if (created?.id && created.name?.toLowerCase().includes('processing')) {
        notify('Reading the recipe. This can take a moment.', 'info');
        watchProcessing(created.id, `That ${image ? 'image' : 'link'} does not seem to contain a recipe.`);
      } else {
        notify('Recipe added', 'success');
      }
    } catch (error) {
      console.error('Failed to add recipe:', error);
      notify(error instanceof Error ? error.message : 'Could not add the recipe', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth>
      <form onSubmit={submit} noValidate>
        <DialogTitle>Add recipe</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            <TextField label="Recipe link" type="url" value={url} onChange={(e) => setUrl(e.target.value)} disabled={!!image} fullWidth />
            <Divider>or</Divider>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              <Button component="label" variant="outlined" startIcon={<Upload />} sx={{ overflowWrap: 'anywhere' }}>
                {image ? image.name : 'Upload a photo'}
                <input hidden type="file" accept="image/*" onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
              </Button>
              {image && <Button onClick={() => setImage(null)}>Remove</Button>}
              <Button startIcon={<Edit />} onClick={() => { close(); onCustom(); }}>Type it in</Button>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={submitting || (!url.trim() && !image)}>
            {submitting ? 'Adding…' : 'Add recipe'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

export default AddRecipeDialog;
