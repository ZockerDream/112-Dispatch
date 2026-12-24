import { describe, expect, it } from "vitest";
import { errorText } from "./api";

describe("errorText", () => {
  it("übersetzt bekannte Codes", () => expect(errorText("lead_only")).toBe("Das darf nur der Fahrzeugführer."));
  it("zeigt unbekannte Codes sichtbar an", () => expect(errorText("xyz")).toBe("Fehler: xyz"));
});
