import { BadRequestException } from '@nestjs/common';
import {
  validateCallbackSchedule,
  getDefaultCallbackSchedule,
  getKolkataParts,
} from './scheduling-validator';

describe('Callback Scheduling Validator (Backend)', () => {
  const getFutureISTDateString = (daysAhead: number, hours: number, minutes: number) => {
    const now = new Date();
    const target = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
    const parts = getKolkataParts(target);
    const h = String(hours).padStart(2, '0');
    const m = String(minutes).padStart(2, '0');
    return `${parts.dateString}T${h}:${m}:00+05:30`;
  };

  const getPastISTDateString = (daysBehind: number, hours: number, minutes: number) => {
    const now = new Date();
    const target = new Date(now.getTime() - daysBehind * 24 * 60 * 60 * 1000);
    const parts = getKolkataParts(target);
    const h = String(hours).padStart(2, '0');
    const m = String(minutes).padStart(2, '0');
    return `${parts.dateString}T${h}:${m}:00+05:30`;
  };

  describe('validateCallbackSchedule', () => {
    it('1. Yesterday 11:00 AM IST -> Rejects with "Please select today or a future date."', () => {
      const yesterdayStr = getPastISTDateString(1, 11, 0);
      expect(() => validateCallbackSchedule(yesterdayStr)).toThrow(
        new BadRequestException('Please select today or a future date.'),
      );
    });

    it('2. Today with past time -> Rejects with "Callback time must be later than the current time."', () => {
      // 10 minutes in the past
      const pastTime = new Date(Date.now() - 10 * 60 * 1000);
      const pastParts = getKolkataParts(pastTime);
      const nowParts = getKolkataParts(new Date());

      // If pastTime is still today in Kolkata
      if (pastParts.dateString === nowParts.dateString) {
        expect(() => validateCallbackSchedule(pastTime.toISOString())).toThrow(
          new BadRequestException('Callback time must be later than the current time.'),
        );
      }
    });

    it('3. Today with current time -> Rejects with "Callback time must be later than the current time."', () => {
      const now = new Date();
      expect(() => validateCallbackSchedule(now.toISOString())).toThrow(
        new BadRequestException('Callback time must be later than the current time.'),
      );
    });

    it('4. Tomorrow 09:00 AM IST (lower business hour bound) -> Accepts', () => {
      const tomorrow9am = getFutureISTDateString(1, 9, 0);
      const result = validateCallbackSchedule(tomorrow9am);
      expect(result).toBeInstanceOf(Date);
      const parts = getKolkataParts(result);
      expect(parts.hour).toBe(9);
      expect(parts.minute).toBe(0);
    });

    it('5. Tomorrow 08:00 PM IST (upper business hour bound: 20:00) -> Accepts', () => {
      const tomorrow8pm = getFutureISTDateString(1, 20, 0);
      const result = validateCallbackSchedule(tomorrow8pm);
      expect(result).toBeInstanceOf(Date);
      const parts = getKolkataParts(result);
      expect(parts.hour).toBe(20);
      expect(parts.minute).toBe(0);
    });

    it('6. Tomorrow 08:01 PM IST (20:01) -> Rejects with "Callbacks can only be scheduled between 9:00 AM and 8:00 PM."', () => {
      const tomorrow801pm = getFutureISTDateString(1, 20, 1);
      expect(() => validateCallbackSchedule(tomorrow801pm)).toThrow(
        new BadRequestException('Callbacks can only be scheduled between 9:00 AM and 8:00 PM.'),
      );
    });

    it('7. Tomorrow 08:59 AM IST (08:59) -> Rejects with "Callbacks can only be scheduled between 9:00 AM and 8:00 PM."', () => {
      const tomorrow859am = getFutureISTDateString(1, 8, 59);
      expect(() => validateCallbackSchedule(tomorrow859am)).toThrow(
        new BadRequestException('Callbacks can only be scheduled between 9:00 AM and 8:00 PM.'),
      );
    });

    it('8. Tomorrow 11:30 PM IST (23:30) -> Rejects with "Callbacks can only be scheduled between 9:00 AM and 8:00 PM."', () => {
      const tomorrowLate = getFutureISTDateString(1, 23, 30);
      expect(() => validateCallbackSchedule(tomorrowLate)).toThrow(
        new BadRequestException('Callbacks can only be scheduled between 9:00 AM and 8:00 PM.'),
      );
    });

    it('9. Invalid or malformed date string -> Rejects with "Please select a valid callback date and time."', () => {
      expect(() => validateCallbackSchedule('not-a-date')).toThrow(
        new BadRequestException('Please select a valid callback date and time.'),
      );
      expect(() => validateCallbackSchedule('')).toThrow(
        new BadRequestException('Please select a valid callback date and time.'),
      );
      expect(() => validateCallbackSchedule(null)).toThrow(
        new BadRequestException('Please select a valid callback date and time.'),
      );
    });
  });

  describe('getDefaultCallbackSchedule', () => {
    it('10. Returns a valid schedule within 09:00–20:00 IST that is strictly in the future', () => {
      const defaultDate = getDefaultCallbackSchedule();
      expect(defaultDate).toBeInstanceOf(Date);
      expect(defaultDate.getTime()).toBeGreaterThan(Date.now());

      const parts = getKolkataParts(defaultDate);
      expect(parts.minutesInDay).toBeGreaterThanOrEqual(9 * 60);
      expect(parts.minutesInDay).toBeLessThanOrEqual(20 * 60);
    });
  });
});
