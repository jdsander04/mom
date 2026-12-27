import { Alert, AlertTitle } from '@mui/material';

/** Keyword-based warnings. Renders nothing when there are none: that does not mean "safe". */
const RecipeWarnings = ({ warnings }: { warnings?: string[] }) => {
  if (!warnings?.length) return null;
  return (
    <Alert severity="warning" variant="outlined">
      <AlertTitle>Check before cooking</AlertTitle>
      {warnings.map((warning) => (
        <div key={warning}>{warning}</div>
      ))}
    </Alert>
  );
};

export default RecipeWarnings;
