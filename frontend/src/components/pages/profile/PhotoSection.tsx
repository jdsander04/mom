import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Avatar, Button, Stack, Typography } from '@mui/material';
import { useAuth } from '../../../contexts/AuthContext';
import { apiService } from '../../../services/api';
import { errorMessage } from '../../../services/accountApi';
import { useNotify } from '../../common/notify';
import Section from './Section';

const PhotoSection = () => {
  const { user, avatarUrl, refreshAvatar } = useAuth();
  const notify = useNotify();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      await apiService.uploadProfileImage(file);
      await refreshAvatar();
      notify('Photo updated');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Section title="Account">
      <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
        <Avatar src={avatarUrl ?? undefined} sx={{ width: 64, height: 64 }}>
          {user?.username.slice(0, 2).toUpperCase()}
        </Avatar>
        <Stack sx={{ flex: '1 1 180px', minWidth: 0 }}>
          <Typography variant="subtitle1" noWrap>{user?.username}</Typography>
          {user?.email && <Typography variant="body2" color="text.secondary" noWrap>{user.email}</Typography>}
        </Stack>
        <Button variant="outlined" onClick={() => inputRef.current?.click()} disabled={uploading}>
          {uploading ? 'Uploading…' : 'Change photo'}
        </Button>
        <input ref={inputRef} type="file" accept="image/*" hidden onChange={upload} />
      </Stack>
    </Section>
  );
};

export default PhotoSection;
