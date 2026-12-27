import type { Dayjs } from 'dayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { DateCalendar } from '@mui/x-date-pickers/DateCalendar';

interface CustomCalendarProps {
  value: Dayjs;
  onChange: (date: Dayjs) => void;
}

const CustomCalendar = ({ value, onChange }: CustomCalendarProps) => (
  <LocalizationProvider dateAdapter={AdapterDayjs}>
    <DateCalendar value={value} onChange={onChange} showDaysOutsideCurrentMonth />
  </LocalizationProvider>
);

export default CustomCalendar;
