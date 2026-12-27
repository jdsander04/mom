import { Alert, AlertTitle, Button } from '@mui/material';

interface ErrorStateProps {
  message: string;
  title?: string;
  onRetry?: () => void;
}

const ErrorState = ({ message, title = 'Something went wrong', onRetry }: ErrorStateProps) => (
  <Alert
    severity="error"
    variant="outlined"
    sx={{ my: 2, bgcolor: 'background.paper' }}
    action={onRetry && <Button color="inherit" size="small" onClick={() => onRetry()}>Try again</Button>}
  >
    <AlertTitle>{title}</AlertTitle>
    {message}
  </Alert>
);

export default ErrorState;
