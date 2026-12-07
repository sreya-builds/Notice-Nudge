export interface CalendarDeadline {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
}

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

function isValidDate(
  year: number,
  month: number,
  day: number,
): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseTime(
  hourText: string | undefined,
  minuteText: string | undefined,
  meridiemText: string | undefined,
): Pick<CalendarDeadline, "hour" | "minute"> {
  if (!hourText) {
    return {};
  }

  let hour = Number(hourText);
  const minute = minuteText ? Number(minuteText) : 0;
  const meridiem = meridiemText?.replace(/\./g, "").toLowerCase();

  if (meridiem === "pm" && hour < 12) {
    hour += 12;
  }

  if (meridiem === "am" && hour === 12) {
    hour = 0;
  }

  if (hour > 23 || minute > 59) {
    return {};
  }

  return { hour, minute };
}

export function extractCalendarDeadline(
  text: string,
): CalendarDeadline | null {
  const namedDate = text.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})(?:\s*,?\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?))?/i,
  );

  if (namedDate) {
    const day = Number(namedDate[1]);
    const month = MONTHS[namedDate[2].toLowerCase()];
    const year = Number(namedDate[3]);

    if (!isValidDate(year, month, day)) {
      return null;
    }

    return {
      year,
      month,
      day,
      ...parseTime(namedDate[4], namedDate[5], namedDate[6]),
    };
  }

  const numericDate = text.match(
    /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s*,?\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?))?/i,
  );

  if (!numericDate) {
    return null;
  }

  // NoticeNudge treats numeric dates as DD/MM/YYYY, the common Indian format.
  const day = Number(numericDate[1]);
  const month = Number(numericDate[2]);
  const year = Number(numericDate[3]);

  if (!isValidDate(year, month, day)) {
    return null;
  }

  return {
    year,
    month,
    day,
    ...parseTime(numericDate[4], numericDate[5], numericDate[6]),
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDateOnly(deadline: CalendarDeadline): string {
  return `${deadline.year}${pad(deadline.month)}${pad(deadline.day)}`;
}

function formatDateTime(deadline: CalendarDeadline): string {
  return `${formatDateOnly(deadline)}T${pad(deadline.hour ?? 0)}${pad(
    deadline.minute ?? 0,
  )}00`;
}

function getNextDate(deadline: CalendarDeadline): CalendarDeadline {
  const date = new Date(
    Date.UTC(deadline.year, deadline.month - 1, deadline.day + 1),
  );

  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function addMinutes(
  deadline: CalendarDeadline,
  minutesToAdd: number,
): CalendarDeadline {
  const date = new Date(
    Date.UTC(
      deadline.year,
      deadline.month - 1,
      deadline.day,
      deadline.hour ?? 0,
      deadline.minute ?? 0,
    ),
  );

  date.setUTCMinutes(date.getUTCMinutes() + minutesToAdd);

  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
  };
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function formatUtcNow(): string {
  const now = new Date();

  return `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(
    now.getUTCDate(),
  )}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(
    now.getUTCSeconds(),
  )}Z`;
}

export function downloadCalendarEvent(input: {
  title: string;
  description: string;
  deadline: CalendarDeadline;
}): void {
  const { deadline, description, title } = input;
  const hasSpecificTime =
    deadline.hour !== undefined && deadline.minute !== undefined;

  const dateLines = hasSpecificTime
    ? [
        `DTSTART;TZID=Asia/Kolkata:${formatDateTime(deadline)}`,
        `DTEND;TZID=Asia/Kolkata:${formatDateTime(
          addMinutes(deadline, 30),
        )}`,
      ]
    : [
        `DTSTART;VALUE=DATE:${formatDateOnly(deadline)}`,
        `DTEND;VALUE=DATE:${formatDateOnly(getNextDate(deadline))}`,
      ];

  const icsContent = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NoticeNudge//Notice Deadline//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:notice-nudge-${Date.now()}@local`,
    `DTSTAMP:${formatUtcNow()}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    ...dateLines,
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const file = new Blob([icsContent], {
    type: "text/calendar;charset=utf-8",
  });

  const fileUrl = URL.createObjectURL(file);
  const link = document.createElement("a");

  link.href = fileUrl;
  link.download = "notice-nudge-deadline.ics";
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(fileUrl), 0);
}