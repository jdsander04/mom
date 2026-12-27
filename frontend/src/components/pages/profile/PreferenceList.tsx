import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Autocomplete, Box, Button, Chip, Stack, TextField, Typography } from '@mui/material';
import { accountApi, errorMessage } from '../../../services/accountApi';
import type { Named } from '../../../services/accountApi';
import { useNotify } from '../../common/notify';
import ErrorState from '../../common/ErrorState';

interface Props {
  title: string;
  label: string;
  path: string;
  suggestionsPath: string;
}

const PreferenceList = ({ title, label, path, suggestionsPath }: Props) => {
  const notify = useNotify();
  const [items, setItems] = useState<Named[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(() => {
    setLoadError('');
    accountApi.getNamed(path).then(setItems).catch((e) => setLoadError(errorMessage(e)));
  }, [path]);

  useEffect(load, [load]);

  useEffect(() => {
    accountApi.getSuggestions(suggestionsPath).then(setSuggestions).catch(() => setSuggestions([]));
  }, [suggestionsPath]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const name = value.trim();
    if (!name) return;
    setSaving(true);
    try {
      const added = await accountApi.addNamed(path, name);
      setItems((prev) => [...prev, added]);
      setValue('');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: Named) => {
    try {
      await accountApi.deleteNamed(path, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  };

  return (
    <Box>
      <Typography variant="h4" component="h3" sx={{ mb: 1 }}>{title}</Typography>
      {loadError && <ErrorState message={loadError} onRetry={load} />}
      {items.length > 0 && (
        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1} sx={{ mb: 1.5 }}>
          {items.map((item) => (
            <Chip key={item.id} label={item.name} onDelete={() => remove(item)} />
          ))}
        </Stack>
      )}
      <Stack component="form" direction="row" spacing={1} onSubmit={add}>
        <Autocomplete
          freeSolo
          fullWidth
          options={suggestions}
          inputValue={value}
          onInputChange={(_, next) => setValue(next)}
          renderInput={(params) => <TextField {...params} label={label} />}
        />
        <Button type="submit" variant="outlined" disabled={saving || !value.trim()}>Add</Button>
      </Stack>
    </Box>
  );
};

export default PreferenceList;
