import { Stack } from '@mui/material'

interface VerticalContainerProps {
  children: React.ReactNode
}

const VerticalContainer = ({ children }: VerticalContainerProps) => <Stack spacing={1.5}>{children}</Stack>

export default VerticalContainer
