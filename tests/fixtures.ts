// Test helper: build an index from the placeholder fixture library.
// The real library/resources.json is empty; tests use the fixture.
import fixtureLibrary from "./fixtures/placeholder-library.json";
import { buildIndex } from "../worker/src/logic/config";
import type { LibraryIndex } from "../worker/src/logic/types";

export function testIndex(): LibraryIndex {
  return buildIndex(fixtureLibrary);
}
