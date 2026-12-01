// The License Manager page as it runs in Organization settings, fed by the made-up organization in people.ts.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { LicencesApp } from "../../../src/features/licences/licencesApp";
import "../../../src/style.css";

createRoot(document.getElementById("root") as HTMLElement).render(<LicencesApp />);
