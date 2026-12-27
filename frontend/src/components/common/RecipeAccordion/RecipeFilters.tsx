import { Box, Chip, InputAdornment, MenuItem, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { Search, ViewList, ViewModule } from '@mui/icons-material';
import { SORT_OPTIONS, type Filters, type SortKey } from './filtering';
import { NOT_MADE_DAYS } from './recipeUtils';

interface Props {
  filters: Filters;
  onChange: (filters: Filters) => void;
  allTags: string[];
  view: 'expanded' | 'list';
  onViewChange: (view: 'expanded' | 'list') => void;
}

const RecipeFilters = ({ filters, onChange, allTags, view, onViewChange }: Props) => {
  const set = (changes: Partial<Filters>) => onChange({ ...filters, ...changes });
  const chip = (label: string, selected: boolean, onClick: () => void) => (
    <Chip
      key={label}
      label={label}
      onClick={onClick}
      color={selected ? 'primary' : 'default'}
      variant={selected ? 'filled' : 'outlined'}
      aria-pressed={selected}
    />
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mb: 2 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <TextField
          placeholder="Search recipes (3+ letters)"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
          sx={{ flex: '1 1 240px' }}
          slotProps={{
            htmlInput: { 'aria-label': 'Search recipes' },
            input: { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> },
          }}
        />
        <TextField select label="Sort" value={filters.sort} onChange={(e) => set({ sort: e.target.value as SortKey })} sx={{ minWidth: 190 }}>
          {SORT_OPTIONS.map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
        </TextField>
        <ToggleButtonGroup size="small" exclusive value={view} onChange={(_, next) => next && onViewChange(next)} aria-label="View">
          <ToggleButton value="expanded" aria-label="With pictures"><ViewModule fontSize="small" /></ToggleButton>
          <ToggleButton value="list" aria-label="Compact list"><ViewList fontSize="small" /></ToggleButton>
        </ToggleButtonGroup>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {chip('Favorites', filters.favorites, () => set({ favorites: !filters.favorites }))}
        {chip(`Not made in ${NOT_MADE_DAYS} days`, filters.stale, () => set({ stale: !filters.stale }))}
        {allTags.map((tag) =>
          chip(`#${tag}`, filters.tags.includes(tag), () =>
            set({ tags: filters.tags.includes(tag) ? filters.tags.filter((t) => t !== tag) : [...filters.tags, tag] }),
          ),
        )}
      </Box>
    </Box>
  );
};

export default RecipeFilters;
