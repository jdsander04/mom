import { useState } from 'react';
import {
  Avatar, Box, Dialog, DialogContent, DialogTitle, List, ListItemAvatar, ListItemButton, ListItemText, TextField,
} from '@mui/material';
import { Restaurant } from '@mui/icons-material';
import { Link } from 'react-router-dom';
import type { RecipeSummary } from '../../../types/recipe';
import EmptyState from '../../common/EmptyState';

interface Props {
  title: string;
  recipes: RecipeSummary[];
  onPick: (recipe: RecipeSummary) => void;
  onClose: () => void;
}

const AddMealDialog = ({ title, recipes, onPick, onClose }: Props) => {
  const [query, setQuery] = useState('');
  const matches = recipes.filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {recipes.length === 0 ? (
          <EmptyState title="No recipes yet" description="Add recipes to your library first." action={<Link to="/recipes">Go to recipes</Link>} />
        ) : (
          <>
            <TextField
              autoFocus
              fullWidth
              placeholder="Search your recipes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !matches[0]) return;
                // Otherwise the same keypress reopens the dialog from the button that regains focus.
                e.preventDefault();
                onPick(matches[0]);
              }}
              slotProps={{ htmlInput: { 'aria-label': 'Search your recipes' } }}
            />
            <Box sx={{ height: 360, overflowY: 'auto', mt: 1 }}>
              <List disablePadding>
                {matches.map((recipe) => (
                  <ListItemButton key={recipe.id} onClick={() => onPick(recipe)}>
                    <ListItemAvatar>
                      <Avatar variant="rounded" src={recipe.image_url || undefined} alt=""><Restaurant /></Avatar>
                    </ListItemAvatar>
                    <ListItemText primary={recipe.name} secondary={recipe.warnings?.join('. ')} />
                  </ListItemButton>
                ))}
              </List>
              {matches.length === 0 && <EmptyState title="No matches" description="Try a different name." />}
            </Box>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AddMealDialog;
