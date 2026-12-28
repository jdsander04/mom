import { Box } from '@mui/material';

/** Photo cards in as many columns as fit; `dense` fills the gap an opened card leaves behind. */
const RecipeGrid = ({ children }: { children: React.ReactNode }) => (
  <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))', gridAutoFlow: 'row dense', gap: 2 }}>
    {children}
  </Box>
);

export default RecipeGrid;
