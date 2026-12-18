/** How much there is on one day. Days with nothing are left out. */
export interface CalendarDay {
  date: string;
  hearings: number;
  appointments: number;
  tasks: number;
}
