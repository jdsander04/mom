import { useEffect, useState } from 'react';
import { Button, TextField } from '@mui/material';
import { apiService } from '../../../services/api';
import { useNotify } from '../../common/notify';
import Section from './Section';

/** What AI agents remember about the household; editable so it can be corrected. */
export default function AssistantNotesSection() {
  const notify = useNotify();
  const [saved, setSaved] = useState<string | null>(null);
  const [text, setText] = useState('');

  useEffect(() => {
    apiService.get<{ text: string }>('/assistant-notes/')
      .then(({ data }) => {
        setSaved(data.text);
        setText(data.text);
      })
      .catch(() => notify("Couldn't load the assistant notes", 'error'));
  }, [notify]);

  const save = async () => {
    try {
      await apiService.put('/assistant-notes/', { text });
      setSaved(text);
      notify('Notes saved');
    } catch {
      notify("Couldn't save the notes", 'error');
    }
  };

  return (
    <Section title="Assistant notes">
      <TextField
        fullWidth multiline minRows={4}
        value={text}
        disabled={saved === null}
        onChange={(e) => setText(e.target.value)}
        placeholder="Brands you buy, sizes, foods to avoid, budget"
        slotProps={{ htmlInput: { 'aria-label': 'Assistant notes', maxLength: 20000 } }}
      />
      <Button variant="outlined" onClick={save} disabled={saved === null || text === saved} sx={{ mt: 1.5 }}>
        Save notes
      </Button>
    </Section>
  );
}
