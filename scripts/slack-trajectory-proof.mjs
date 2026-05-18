const LIFECYCLE_NAMES = new Set(["tool.call", "tool.result"]);
const ID_KEYS = ["id", "itemId", "toolCallId", "callId"];
const NAME_KEYS = ["type", "event", "kind", "name"];

function collectStringFields(value, keys) {
  const fields = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fields;
  }
  for (const key of keys) {
    const field = value[key];
    if (typeof field === "string") {
      fields.push(field);
    }
  }
  return fields;
}

function lifecycleNameFor(record) {
  for (const name of collectStringFields(record, NAME_KEYS)) {
    if (LIFECYCLE_NAMES.has(name)) {
      return name;
    }
    if (name === "toolCall") {
      return "tool.call";
    }
    if (name === "toolResult") {
      return "tool.result";
    }
  }
  if (record?.role === "toolResult") {
    return "tool.result";
  }
  if (record?.event && typeof record.event === "object" && !Array.isArray(record.event)) {
    for (const name of collectStringFields(record.event, NAME_KEYS)) {
      if (LIFECYCLE_NAMES.has(name)) {
        return name;
      }
    }
  }
  return null;
}

function objectField(value, key) {
  const field = value?.[key];
  return field && typeof field === "object" && !Array.isArray(field) ? field : null;
}

function idFor(record) {
  const candidates = [record, objectField(record, "event")];
  const data = objectField(record, "data");
  if (data) {
    candidates.push(data, objectField(data, "message"));
  }

  for (const candidate of candidates) {
    const id = collectStringFields(candidate, ID_KEYS)[0];
    if (id) {
      return id;
    }
  }
  return null;
}

function sortedDistinct(values) {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function formatIds(ids) {
  return `[${ids.join(", ")}]`;
}

function createFailureMessage(callIds, resultIds) {
  return [
    "tool lifecycle proof failed:",
    `observed tool.call count=${callIds.length} ids=${formatIds(callIds)};`,
    `tool.result count=${resultIds.length} ids=${formatIds(resultIds)}`,
  ].join(" ");
}

function lifecycleRecordsFor(record) {
  const records = [record];
  const messages = record?.data?.messagesSnapshot;
  if (!Array.isArray(messages)) {
    return records;
  }

  for (const message of messages) {
    if (!message || typeof message !== "object" || Array.isArray(message)) {
      continue;
    }
    records.push(message);
    const content = message.content;
    if (!Array.isArray(content)) {
      continue;
    }
    for (const item of content) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        records.push(item);
      }
    }
  }
  return records;
}

export function analyzeSlackTrajectoryToolLifecycle(jsonl, options = {}) {
  const marker = options.marker?.trim();
  const callIds = [];
  const resultIds = [];

  for (const rawLine of jsonl.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || (marker && !rawLine.includes(marker))) {
      continue;
    }

    let record;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }

    for (const candidate of lifecycleRecordsFor(record)) {
      const lifecycleName = lifecycleNameFor(candidate);
      if (!lifecycleName) {
        continue;
      }
      const id = idFor(candidate);
      if (!id) {
        continue;
      }
      if (lifecycleName === "tool.call") {
        callIds.push(id);
      } else {
        resultIds.push(id);
      }
    }
  }

  return {
    callIds: sortedDistinct(callIds),
    resultIds: sortedDistinct(resultIds),
  };
}

export function validateSlackTrajectoryToolLifecycle(jsonl, options = {}) {
  const proof = analyzeSlackTrajectoryToolLifecycle(jsonl, options);
  const expectedIds = proof.callIds;
  const resultIds = proof.resultIds;
  const matches =
    expectedIds.length === 2 &&
    resultIds.length === 2 &&
    expectedIds.every((id, index) => resultIds[index] === id);

  if (!matches) {
    throw new Error(createFailureMessage(expectedIds, resultIds));
  }

  return proof;
}
