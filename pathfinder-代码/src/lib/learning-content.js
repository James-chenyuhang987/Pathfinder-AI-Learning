export const UNCHANGED_CONTENT_SENTINEL = "__UNCHANGED__";

function sectionBetween(content, startMarker, endMarker) {
  const start = content.indexOf(startMarker);
  if (start < 0) return "";
  const end = endMarker ? content.indexOf(endMarker, start + startMarker.length) : -1;
  return content.slice(start, end < 0 ? undefined : end);
}

function numberedItems(section) {
  return [...section.matchAll(/^\s*(?:[-*]\s*)?(?:\*\*)?(\d{1,2})[.)](?:\*\*)?\s+/gm)]
    .map((match) => Number(match[1]));
}

function hasExactNumbering(items, expectedCount) {
  const uniqueItems = new Set(items);
  return (
    items.length === expectedCount &&
    uniqueItems.size === expectedCount &&
    [...Array(expectedCount)].every((_, index) => uniqueItems.has(index + 1))
  );
}

function headingMarkerIndex(content, marker) {
  const escapedMarker = marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return content.search(new RegExp(`^\\s*#{1,6}\\s+.*${escapedMarker}.*$`, "mi"));
}

export function learningContentStructureIssues(content, scenarioType = "daily_checkin") {
  if (typeof content !== "string" || !content.trim()) {
    return ["The generated lesson is empty."];
  }

  const issues = [];
  const isConflict = scenarioType === "conflict_avoidance";
  const requiredMarkers = isConflict
    ? [
        "Day Positioning",
        "Quick Review of Key Points",
        "Lightweight Insulated Practice Questions",
        "Answer Submission",
        "Flexible Adjustment Rules",
      ]
    : [
        "5-Minute Review of Previous Knowledge Points",
        "Today's Knowledge Point Explanation",
        "Today's Practice Questions",
        "Basic Minimum Questions",
        "Advanced Sprint Questions",
        "Answer Submission Format",
        "Preview of Tomorrow",
      ];
  const markerIndexes = requiredMarkers.map((marker) => headingMarkerIndex(content, marker));
  markerIndexes.forEach((index, markerIndex) => {
    if (index < 0) issues.push(`Missing required section: ${requiredMarkers[markerIndex]}.`);
  });
  if (
    markerIndexes.every((index) => index >= 0) &&
    markerIndexes.some((index, markerIndex) => markerIndex > 0 && index <= markerIndexes[markerIndex - 1])
  ) {
    issues.push("Required lesson sections are not in the expected order.");
  }
  if (
    isConflict &&
    (content.includes("Advanced Sprint Questions") || content.includes("AS/Advanced:"))
  ) {
    issues.push("Conflict avoidance lessons cannot contain advanced questions.");
  }

  const basicSection = sectionBetween(
    content,
    isConflict ? "Lightweight Insulated Practice Questions" : "Basic Minimum Questions",
    isConflict ? "Answer Submission" : "Advanced Sprint Questions",
  );
  const basicItems = numberedItems(basicSection);
  if (!hasExactNumbering(basicItems, 10)) {
    issues.push("The lesson must contain exactly 10 uniquely numbered basic questions.");
  }

  if (!isConflict) {
    const advancedSection = sectionBetween(
      content,
      "Advanced Sprint Questions",
      "Answer Submission Format",
    );
    const advancedItems = numberedItems(advancedSection);
    if (!hasExactNumbering(advancedItems, 5)) {
      issues.push("The lesson must contain exactly 5 uniquely numbered advanced questions.");
    }
  }
  if (
    !content.includes("DR/Basic:") ||
    (!isConflict && !content.includes("AS/Advanced:"))
  ) {
    issues.push("The answer submission template is incomplete.");
  }

  return issues;
}

export function resolveVerifiedContent(generatedContent, verification) {
  if (verification.verdict === "PASS") {
    return generatedContent;
  }
  if (
    verification.verdict === "CORRECTED" &&
    verification.verified_content !== UNCHANGED_CONTENT_SENTINEL &&
    verification.verified_content.trim()
  ) {
    return verification.verified_content;
  }
  throw new Error("The AI verifier did not return the corrected lesson content.");
}

export function lessonQuestions(content = "", reviewOnly = false) {
  function questions(start, end, count) {
    const section = sectionBetween(content, start, end).replace(/\n\s*#{1,6}[^\n]*$/, "");
    const matches = [...section.matchAll(/^\s*(?:[-*]\s*)?(?:\*\*)?(\d{1,2})[.)](?:\*\*)?\s+/gm)];
    const prompts = Array(count).fill("");
    matches.forEach((match, index) => {
      const number = Number(match[1]);
      if (number > 0 && number <= count) {
        prompts[number - 1] = section.slice(match.index + match[0].length, matches[index + 1]?.index).trim();
      }
    });
    return prompts;
  }
  return reviewOnly
    ? { basic: questions("Lightweight Insulated Practice Questions", "Answer Submission", 10), advanced: [] }
    : {
      basic: questions("Basic Minimum Questions", "Advanced Sprint Questions", 10),
      advanced: questions("Advanced Sprint Questions", "Answer Submission Format", 5),
    };
}
