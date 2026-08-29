const REQUIRED_TEXT_FIELDS = {
  program_name: "Learning program",
  current_foundation: "Current foundation",
  total_duration: "Planned total duration",
  minimum_goal: "Minimum goal",
  sprint_goal: "Sprint goal",
};

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isSetupFieldValid(form, field) {
  if (Object.prototype.hasOwnProperty.call(REQUIRED_TEXT_FIELDS, field)) {
    return typeof form?.[field] === "string" && Boolean(form[field].trim());
  }
  if (field === "start_date") return isValidIsoDate(form?.start_date);
  if (field === "daily_available_minutes") {
    const minutes = Number(form?.daily_available_minutes);
    return Number.isInteger(minutes) && minutes >= 10 && minutes <= 480;
  }
  return true;
}

export function setupFormIssues(form) {
  if (!form || typeof form !== "object") return ["Setup details are missing."];

  const issues = [];
  Object.entries(REQUIRED_TEXT_FIELDS).forEach(([field, label]) => {
    if (!isSetupFieldValid(form, field)) issues.push(`${label} is required.`);
  });
  if (!isSetupFieldValid(form, "start_date")) {
    issues.push("Start date must be a valid date.");
  }
  if (!isSetupFieldValid(form, "daily_available_minutes")) {
    issues.push("Daily available duration must be a whole number from 10 to 480 minutes.");
  }

  const conflictStart = form.conflict_avoidance_start?.trim() || "";
  const conflictEnd = form.conflict_avoidance_end?.trim() || "";
  if (Boolean(conflictStart) !== Boolean(conflictEnd)) {
    issues.push("Conflict avoidance requires both a start date and an end date.");
  } else if (conflictStart && conflictEnd) {
    if (!isValidIsoDate(conflictStart) || !isValidIsoDate(conflictEnd)) {
      issues.push("Conflict avoidance dates must be valid dates.");
    } else if (conflictStart > conflictEnd) {
      issues.push("Conflict avoidance end date cannot be before its start date.");
    }
  }

  return issues;
}
