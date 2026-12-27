import { Box, IconButton, TextField } from '@mui/material';
import { Delete, DragIndicator } from '@mui/icons-material';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { StepRow } from './recipeForm';

interface Props {
  step: StepRow;
  index: number;
  onChange: (text: string) => void;
  onRemove: () => void;
}

/** A sortable step. Only the handle drags, so the text field behaves normally. */
const StepFields = ({ step, index, onChange, onRemove }: Props) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: step.key });

  return (
    <Box
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, opacity: isDragging ? 0.5 : 1 }}
    >
      <IconButton ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Move step ${index + 1}`} sx={{ cursor: 'grab', touchAction: 'none' }}>
        <DragIndicator fontSize="small" />
      </IconButton>
      <TextField
        label={`Step ${index + 1}`}
        value={step.text}
        onChange={(e) => onChange(e.target.value)}
        multiline
        minRows={2}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 1000 } }}
      />
      <IconButton aria-label={`Remove step ${index + 1}`} onClick={onRemove}>
        <Delete fontSize="small" />
      </IconButton>
    </Box>
  );
};

export default StepFields;
