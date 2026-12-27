import { IconButton, InputAdornment, TextField, Tooltip } from '@mui/material';
import { ContentCopy } from '@mui/icons-material';
import { useNotify } from '../../common/notify';

const CopyField = ({ label, value }: { label: string; value: string }) => {
  const notify = useNotify();

  const copy = async () => {
    try {
      // Unavailable on plain http (other than localhost).
      await navigator.clipboard.writeText(value);
      notify('Copied');
    } catch {
      notify('Could not copy. Select the text and copy it yourself.', 'warning');
    }
  };

  return (
    <TextField
      label={label}
      value={value}
      fullWidth
      multiline
      onFocus={(e) => e.target.select()}
      slotProps={{
        input: {
          readOnly: true,
          sx: { fontFamily: 'monospace' },
          endAdornment: (
            <InputAdornment position="end">
              <Tooltip title="Copy">
                <IconButton edge="end" aria-label={`Copy ${label.toLowerCase()}`} onClick={copy}>
                  <ContentCopy fontSize="small" />
                </IconButton>
              </Tooltip>
            </InputAdornment>
          ),
        },
      }}
    />
  );
};

export default CopyField;
