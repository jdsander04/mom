import { Autocomplete, Box, Button, TextField, Typography } from '@mui/material';
import { Add } from '@mui/icons-material';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import IngredientFields from './IngredientFields';
import StepFields from './StepFields';
import { newIngredient, newStep, type RecipeFormValue } from './recipeForm';

interface Props {
  value: RecipeFormValue;
  onChange: (value: RecipeFormValue) => void;
  tagOptions?: string[];
}

const MAX_TAG_LENGTH = 30;

// Same rules as the server: trimmed, unique ignoring case, at most 20
const cleanTags = (tags: string[]) => {
  const unique = new Map<string, string>();
  tags.forEach((raw) => {
    const tag = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TAG_LENGTH);
    if (tag && !unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), tag);
  });
  return [...unique.values()].slice(0, 20);
};

const EditableRecipeDetails = ({ value, onChange, tagOptions = [] }: Props) => {
  const { name, serves, ingredients, steps, tags } = value;
  const set = (changes: Partial<RecipeFormValue>) => onChange({ ...value, ...changes });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = steps.findIndex((s) => s.key === active.id);
    const to = steps.findIndex((s) => s.key === over.id);
    set({ steps: arrayMove(steps, from, to) });
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, pt: 1 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <TextField label="Recipe name" required value={name} onChange={(e) => set({ name: e.target.value })} sx={{ flex: '1 1 260px' }} slotProps={{ htmlInput: { maxLength: 200 } }} />
        <TextField
          label="Serves"
          type="number"
          value={serves}
          onChange={(e) => set({ serves: parseInt(e.target.value, 10) || '' })}
          sx={{ width: 100 }}
          slotProps={{ htmlInput: { min: 1, max: 1000 } }}
        />
      </Box>

      <Autocomplete
        multiple
        freeSolo
        autoSelect
        size="small"
        options={tagOptions}
        value={tags}
        onChange={(_, next) => set({ tags: cleanTags(next) })}
        renderInput={(params) => <TextField {...params} label="Tags" helperText="Type a tag and press Enter" />}
      />

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, alignItems: 'stretch' }}>
        <Typography variant="h4" component="h3">Ingredients</Typography>
        {ingredients.map((ingredient, i) => (
          <IngredientFields
            key={ingredient.key}
            ingredient={ingredient}
            index={i}
            onChange={(changes) => set({ ingredients: ingredients.map((row) => (row.key === ingredient.key ? { ...row, ...changes } : row)) })}
            onRemove={() => set({ ingredients: ingredients.filter((row) => row.key !== ingredient.key) })}
          />
        ))}
        <Button startIcon={<Add />} sx={{ alignSelf: 'flex-start' }} onClick={() => set({ ingredients: [...ingredients, newIngredient()] })}>
          Add ingredient
        </Button>
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography variant="h4" component="h3">Directions</Typography>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={steps.map((s) => s.key)} strategy={verticalListSortingStrategy}>
            {steps.map((step, i) => (
              <StepFields
                key={step.key}
                step={step}
                index={i}
                onChange={(text) => set({ steps: steps.map((row) => (row.key === step.key ? { ...row, text } : row)) })}
                onRemove={() => set({ steps: steps.filter((row) => row.key !== step.key) })}
              />
            ))}
          </SortableContext>
        </DndContext>
        <Button startIcon={<Add />} sx={{ alignSelf: 'flex-start' }} onClick={() => set({ steps: [...steps, newStep()] })}>
          Add step
        </Button>
      </Box>
    </Box>
  );
};

export default EditableRecipeDetails;
