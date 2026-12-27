import { useCallback, useEffect, useState } from 'react';
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, IconButton, LinearProgress, Typography } from '@mui/material';
import { ArrowBack, ArrowForward, Check, Close, Timer as TimerIcon } from '@mui/icons-material';
import type { Recipe } from '../../../types/recipe';
import { useNotify } from '../notify';
import { formatClock, parseDurations } from './durations';
import { formatIngredients, formatSteps } from './recipeUtils';
import RecipeWarnings from './RecipeWarnings';
import { useTimers } from './useTimers';
import { useWakeLock } from './useWakeLock';

interface Props {
  recipe: Recipe;
  onClose: () => void;
  onMade: () => void;
}

/** Mounted only while cooking, so step and timers reset on close. */
const CookingMode = ({ recipe, onClose, onMade }: Props) => {
  const notify = useNotify();
  const steps = formatSteps(recipe);
  const ingredients = formatIngredients(recipe);
  const [index, setIndex] = useState(0);
  const [confirmClose, setConfirmClose] = useState(false);
  const awake = useWakeLock(true);
  const onTimerDone = useCallback((label: string) => notify(`Timer done: ${label}`, 'info'), [notify]);
  const { timers, running, start, dismiss } = useTimers(onTimerDone);
  const last = Math.max(0, steps.length - 1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(last, i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);

  const requestClose = () => (running ? setConfirmClose(true) : onClose());

  return (
    <Dialog fullScreen open onClose={requestClose} aria-labelledby="cooking-title" slotProps={{ paper: { sx: { borderRadius: 0 } } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: { xs: 2, md: 4 }, py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography id="cooking-title" variant="h2" noWrap>{recipe.name}</Typography>
          {steps.length > 0 && <Typography variant="body2" color="text.secondary">Step {index + 1} of {steps.length}</Typography>}
        </Box>
        <IconButton onClick={requestClose} aria-label="Close cooking mode"><Close /></IconButton>
      </Box>
      <LinearProgress variant="determinate" value={steps.length ? ((index + 1) / steps.length) * 100 : 0} />

      {timers.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, px: { xs: 2, md: 4 }, pt: 2 }}>
          {timers.map((t) => (
            <Chip
              key={t.id}
              icon={<TimerIcon />}
              color={t.remaining === 0 ? 'warning' : 'primary'}
              label={`${t.label}: ${t.remaining === 0 ? 'done' : formatClock(t.remaining)}`}
              onDelete={() => dismiss(t.id)}
            />
          ))}
        </Box>
      )}

      <DialogContent sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 4, px: { xs: 2, md: 4 }, py: 3 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {!awake && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              This browser can't keep the screen on. You may want to lengthen your screen timeout.
            </Typography>
          )}
          <Typography aria-live="polite" sx={{ fontSize: { xs: '1.5rem', md: '2.25rem' }, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
            {steps[index] ?? 'This recipe has no directions.'}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 3 }}>
            {parseDurations(steps[index] ?? '').map((duration, n) => (
              <Button
                key={`${index}-${n}`}
                variant="outlined"
                size="large"
                startIcon={<TimerIcon />}
                onClick={() => start(`${index}-${n}`, `Step ${index + 1}, ${duration.label}`, duration.seconds)}
              >
                Start {duration.label} timer
              </Button>
            ))}
          </Box>
        </Box>
        <Box sx={{ width: { md: 320 }, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <RecipeWarnings warnings={recipe.warnings} />
          <div>
            <Typography variant="h3">Ingredients</Typography>
            <Box component="ul" sx={{ pl: 2.5, '& li': { mb: 1 } }}>
              {ingredients.map((ingredient, i) => <li key={i}>{ingredient}</li>)}
            </Box>
          </div>
        </Box>
      </DialogContent>

      <DialogActions sx={{ borderTop: 1, borderColor: 'divider', justifyContent: 'space-between' }}>
        <Button size="large" startIcon={<ArrowBack />} disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous</Button>
        {index < last ? (
          <Button size="large" variant="contained" endIcon={<ArrowForward />} onClick={() => setIndex(index + 1)}>Next</Button>
        ) : (
          <Button size="large" variant="contained" startIcon={<Check />} onClick={() => { onMade(); requestClose(); }}>Made it</Button>
        )}
      </DialogActions>

      <Dialog open={confirmClose} onClose={() => setConfirmClose(false)}>
        <DialogTitle>Stop timers?</DialogTitle>
        <DialogContent>
          <DialogContentText>Closing cooking mode stops any running timers.</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmClose(false)}>Keep cooking</Button>
          <Button color="error" onClick={onClose}>Close anyway</Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
};

export default CookingMode;
