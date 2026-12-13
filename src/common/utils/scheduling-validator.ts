import { BadRequestException } from '@nestjs/common';

export const TIMEZONE_IST = 'Asia/Kolkata';
export const BUSINESS_HOURS_START_MINUTES = 9 * 60; // 09:00 AM (540 mins)
export const BUSINESS_HOURS_END_MINUTES = 20 * 60;   // 08:00 PM (1200 mins)

export interface KolkataDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateString: string; // YYYY-MM-DD
  minutesInDay: number;
}

export function getKolkataParts(date: Date): KolkataDateTimeParts {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE_IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const p: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      p[part.type] = part.value;
    }
  }

  const year = parseInt(p.year, 10);
  const month = parseInt(p.month, 10);
  const day = parseInt(p.day, 10);
  let hour = parseInt(p.hour, 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(p.minute, 10);
  const second = parseInt(p.second, 10);

  const dateString = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const minutesInDay = hour * 60 + minute;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateString,
    minutesInDay,
  };
}

/**
 * Validates callback schedule timestamp against Pinora business rules:
 * 1. Must be a valid unambiguous datetime.
 * 2. Cannot be a past calendar date in Asia/Kolkata.
 * 3. Must be strictly later than the current datetime (scheduled_at > now).
 * 4. Must fall within business hours (09:00 AM to 08:00 PM inclusive in Asia/Kolkata).
 *
 * Throws BadRequestException (HTTP 400) with specific error messages on failure.
 */
export function validateCallbackSchedule(scheduledAtInput: string | Date | undefined | null): Date {
  if (!scheduledAtInput) {
    throw new BadRequestException('Please select a valid callback date and time.');
  }

  let date: Date;
  if (typeof scheduledAtInput === 'string') {
    const trimmed = scheduledAtInput.trim();
    if (!trimmed) {
      throw new BadRequestException('Please select a valid callback date and time.');
    }
    date = new Date(trimmed);
  } else if (scheduledAtInput instanceof Date) {
    date = scheduledAtInput;
  } else {
    throw new BadRequestException('Please select a valid callback date and time.');
  }

  if (isNaN(date.getTime())) {
    throw new BadRequestException('Please select a valid callback date and time.');
  }

  const now = new Date();
  const dateKolkata = getKolkataParts(date);
  const nowKolkata = getKolkataParts(now);

  // 1. Past date check (in Asia/Kolkata calendar day)
  if (dateKolkata.dateString < nowKolkata.dateString) {
    throw new BadRequestException('Please select today or a future date.');
  }

  // 2. Past or current time check (strictly later than current timestamp)
  if (date.getTime() <= now.getTime()) {
    throw new BadRequestException('Callback time must be later than the current time.');
  }

  // 3. Working hours check: 09:00 to 20:00 (inclusive) in Asia/Kolkata
  // 09:00 (540m) is valid; 20:00 (1200m) is valid; 20:01 (1201m) is invalid; 08:59 (539m) is invalid.
  if (
    dateKolkata.minutesInDay < BUSINESS_HOURS_START_MINUTES ||
    dateKolkata.minutesInDay > BUSINESS_HOURS_END_MINUTES
  ) {
    throw new BadRequestException('Callbacks can only be scheduled between 9:00 AM and 8:00 PM.');
  }

  return date;
}

/**
 * Returns default valid future callback schedule in Asia/Kolkata:
 * - If today has remaining business hours slots (> now and <= 20:00), returns next 15-min slot today.
 * - If today is past 20:00 or no valid slots remain today, returns tomorrow at 09:00 AM IST.
 */
export function getDefaultCallbackSchedule(): Date {
  const now = new Date();
  const nowParts = getKolkataParts(now);
  const currentMinutes = nowParts.minutesInDay;

  // Round up to next 15 min slot
  let targetMinutes = Math.ceil((currentMinutes + 1) / 15) * 15;
  if (targetMinutes < BUSINESS_HOURS_START_MINUTES) {
    targetMinutes = BUSINESS_HOURS_START_MINUTES;
  }

  if (targetMinutes <= BUSINESS_HOURS_END_MINUTES) {
    const hours = Math.floor(targetMinutes / 60);
    const mins = targetMinutes % 60;
    const isoString = `${nowParts.dateString}T${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:00+05:30`;
    return new Date(isoString);
  }

  // Next calendar day at 09:00 AM IST
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowParts = getKolkataParts(tomorrow);
  const isoString = `${tomorrowParts.dateString}T09:00:00+05:30`;
  return new Date(isoString);
}
