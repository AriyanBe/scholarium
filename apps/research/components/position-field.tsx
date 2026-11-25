"use client";
import { useState } from "react";

export const positions = [
  "Undergraduate student",
  "Graduate student",
  "Master's student",
  "Doctoral student (PhD)",
  "Medical student",
  "Professional degree student",
  "Postdoctoral researcher",
  "Research assistant",
  "Research associate",
  "Research scientist",
  "Lecturer",
  "Assistant professor",
  "Associate professor",
  "Professor",
  "Professor emeritus",
  "Physician",
  "Physician-scientist",
  "Independent researcher",
  "Industry researcher",
  "Prefer not to disclose",
];

export function PositionField({
  value,
  onChange,
  required = false,
}: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const [custom, setCustom] = useState(false);
  const other = custom || (!!value && !positions.includes(value));
  return (
    <div>
      <label>
        Academic or professional position (self-reported)
        <select
          required={required}
          value={other ? "Other" : value}
          onChange={(event) => {
            setCustom(event.target.value === "Other");
            onChange(event.target.value === "Other" ? "" : event.target.value);
          }}
        >
          <option value="">Select a position</option>
          {[
            ...positions.slice(0, -1),
            "Other",
            positions[positions.length - 1]!,
          ].map((position) => (
            <option key={position}>{position}</option>
          ))}
        </select>
      </label>
      {other && (
        <label>
          Custom position
          <input
            required
            maxLength={200}
            pattern=".*\S.*"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      )}
    </div>
  );
}
