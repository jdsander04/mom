import { Box, CircularProgress, Typography } from '@mui/material';

const LoadingState = ({ label = 'Loading…' }: { label?: string }) => (
  <Box role="status" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, py: 8 }}>
    <CircularProgress size={28} />
    <Typography variant="body2" color="text.secondary">{label}</Typography>
  </Box>
);

export default LoadingState;
