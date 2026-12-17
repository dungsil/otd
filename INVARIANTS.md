# Conversion invariants and regression evidence

Scope is the 67 commits reachable at `01a72ea`, the converter, and locally executable workflow behavior. These are hand proofs for the stated domains and finite executable checks. External services, dependency internals and arbitrary malformed documents remain outside the proofs.

## Proofs

1. **Merge disjointness.** Assume a new worksheet, valid Excel coordinates and successful synchronous ExcelJS 4.4 calls. Let `r` be the next line and `M` the set of indexed merge rectangles. Initially `r = 2` and `M = ∅`. Maintain `∀ m ∈ M, bottom(m) < r`. A line records at most one rectangle with top and bottom `r`, then the next line is `r + 1`. A gap only increases `r`. Outlining adds no merges. By induction every new rectangle is disjoint from every previous one. Its master address has a new row number, so adding the singleton index to the prior index cannot overwrite any entry. The original index is restored in `finally`. This argument would fail for vertical merges or cursor rewinds. Recheck the private `_merges` representation when upgrading ExcelJS. For `m` merges the old intersection scan made `m(m−1)/2` checks. The new scan sees zero prior ranges per insertion.
2. **Override identity.** With dereferenced parameters and locations in `{path, query, header, cookie}`, the first `|` uniquely separates location and name even if a name contains `|`. After any prefix of the path parameters followed by operation parameters, the map holds the last value of each key in first-occurrence order. This holds for the empty map. A new key appends, and replacing an existing key preserves its position. Induction gives operation precedence, and a fresh map per operation prevents cross-operation overrides.
3. **Sheet uniqueness.** Assume an initially lowercase set of size `n`, sufficient memory and exact integer suffixes through `n + 2`. For `i ≥ 2` each candidate ends in a distinct decimal ` (i)` suffix, preserved by lowercasing. None equals `history`. At most `n` of these `n + 1` candidates can already be taken. Insertion therefore terminates and increases the set size by one. The prefix has at most `31 − length(suffix)` UTF-16 units. Removing a dangling high surrogate and trailing whitespace or apostrophes cannot increase the length. This proves uniqueness under JavaScript lowercase comparison, without assuming every spreadsheet locale has identical collation.
4. **Tab correspondence.** For the same immutable input, each renderer emits overview, authentication iff the scheme count is positive, and the endpoint list. Both traverse the same ordered tag groups. After processing any prefix of endpoints, each group contains exactly that prefix filtered by tag occurrence, with multiplicity, because each occurrence appends once. Empty tag arrays contribute one `기타` occurrence. Both renderers allocate names in that order with identical reserved names. The result holds for successful conversions, independent of cell formatting.
5. **Bounded schema traversal.** Property descent increases depth by one and returns no fields above depth 5. Composition descent increases its own depth by one and stops expanding above 10. For finite branching these recursions terminate even when a reference points to an ancestor. This gives no resource bound independent of branching factor and says nothing about the external sample generator.

## Extraction properties

**Method ordering.** For each path, the extractor visits each supported method exactly once in the fixed order GET, POST, PATCH, PUT, DELETE, HEAD, OPTIONS. Each iteration appends one endpoint iff the method exists. The output for that path is thus the subsequence induced by membership, independent of declaration order. The regression for `e071fe1` checks all 128 subsets in forward and reverse order.

**Form-style arrays.** For nonempty arrays of well-formed Unicode strings and a nonempty well-formed parameter name, `encodeURIComponent` encodes literal `&`, `=`, `+`, `%` and `,` in the data. Only the renderer can introduce unescaped separators. In exploded form each pair therefore decodes to the original name and one item, in order. In compact form split the raw value on commas before decoding. Empty arrays are excluded because the compact representation of `[]` and `[""]` is identical.

**Example precedence.** While visiting media entries in a group, insert a named example only if its value is defined and its name is absent from the group. The first occurrence therefore wins by induction. A media entry contributes its single example only when it supplies no defined named examples and the default key is still free. The test exercises false, zero, null, empty strings, Unicode and object values. A differential check against the prior implementation matched 512 combinations of three media entries and seven repository fixtures.

## Preview properties

**One active tab.** Within a freshly rendered preview, the overview is created first and activated immediately. Each subsequent tab starts inactive and gets its own button and panel with the same numeric index. Assuming no external DOM changes, each click clears the previous pair, selects the clicked pair and adds the active class to both. This preserves exactly one pair by induction, even when clicking the current tab. Selection updates at most four class memberships independent of the number of tabs. A new render replaces the entire old navigation and creates its own state.

**Sample text.** For a string sample value `s`, the preview constructs a `pre` element with one string child via DOM `append`. The DOM converts the string to a text node without an HTML parsing step, so its text content is `s`. No tag in `s` creates an element. This concerns DOM text, independently of CSS whitespace rendering or Excel format limits. The browser test also reads the generated workbook for four string families in both request and response bodies.

**Latest input wins.** Assume normal event-loop execution and no unrelated DOM mutation. A text edit, selected file, valid URL load or export invalidates the previous signal synchronously, before any new asynchronous work or debounce. Abort is irreversible. File and URL reads check the signal before assigning the document and its origin. Parsing checks it before rendering, and completion and errors check it before updating status or clearing the preview. Thus after a later action begins, an earlier continuation cannot replace that action's input, preview or status. Network cancellation saves work but the proof also holds for transports that ignore cancellation. This does not guarantee that the last preview is immediately replaced during the 300 ms debounce.

**Export identity.** On a conversion click the handler captures the text, base URL and output name before its first suspension. A newer input can suppress UI updates but does not cancel the explicit download. The export uses the captured name even when references return after another file was opened. The remote reference contents themselves are fetched on demand and can change on the server.

## Gradle plugin properties

**Validated cleanup.** Let `M` be the decoded manifest. Before any deletion, every entry must be canonical URL-safe Base64, a portable `.xlsx` file name and neither an input, the executable nor a directory. Any violation throws while the set of pending deletions is still only in memory, so no file is removed. If every entry passes, only manifest entries outside the current plan are deleted, and each lies directly in the output directory. The Gradle test checks four invalid second entries and verifies that the valid first entry's file still exists.

**Inputs are not outputs.** Each planned output is `directory/name` where `name` is a validated file name. The plan rejects an output equal to any normalized input, and execution rejects outputs equal to the executable. Thus `--force` cannot overwrite the OpenAPI source or the tool. This uses exact normalized path equality. Hard links, symbolic links and case-insensitive aliases to inputs are not detected.

**Release asset coverage.** `scripts/build-exe.mjs` and the workflow test take platform names from one list. The test requires the draft upload in both release and nightly workflows to contain exactly the `dist/exe` files produced from that list.

## CLI properties

**Argument precedence.** For every prefix ending at a completed option or positional token, either parsing has terminated or the parser retains the first positional input, the last valid output option and the disjunction of force flags. The empty prefix satisfies the claim. A positional token sets only an empty input, force only sets its flag, and an output option consumes exactly one valid following path or throws. Help and version return immediately. Unknown options throw immediately. By induction no subsequent token can change an earlier return or error. The integration test checks both short and long flags, including which stream receives the diagnostic.

**Exit status.** For any declared error code and an unmodified exit table, `AppError.exitCode` looks up only its code. The getter therefore ignores message, hint and cause. The test enumerates all eight codes with and without a cause and independently checks the complete key set. The CLI sends application errors to stderr before exiting with this status.

## Counterexamples

| Assumption | Witness and outcome |
| --- | --- |
| Encoding only query values is sufficient | An exploded parameter called `a&b` became `a&b=a&a&b=b`, which has no `a&b` key after decoding. The renderer now encodes the name as well. |
| A slow URL load is harmless after a text edit | A delayed 200 overwrote the newer text and a delayed 404 cleared its preview. Both cases now preserve the newer state. |
| Download name always matches the selected input | While a relative reference was pending, opening another file changed the download name. The export now captures its filename at click time. |
| Escaped HTML preserves every sample | A sample starting with a newline lost the initial line feed when parsed inside `pre`. The preview now inserts sample text directly as a DOM node. |
| Manifest cleanup is all-or-nothing | With entries `old.xlsx` and then `../outside.xlsx`, `notes.txt`, `sub/../other.xlsx` or the manifest name, the old plugin deleted `old.xlsx` before rejecting the later entry. Cleanup now validates first. |
| Generated output never replaces an input | With an input `API.XLSX` in the output directory and `outputFileName = API.XLSX`, the plan targeted the input itself and OTD ran with `--force`. Such plans are now rejected. |
| Every converter change refreshes the preview | The preview workflow watched only writer, transformer, model and static paths. Changes to `src/index.ts`, `src/utils` or `src/parser` did not rebuild it. The trigger now covers `src/**`. |
| Collision suffixes always succeed | The 100th identical name reused `(99)`. The allocator now continues until a free name exists. |
| Truncation preserves Excel names | Thirty `x` characters followed by `'y` or `😀` left a trailing apostrophe or half of a surrogate pair. The allocator now repairs the boundary. |
| Composition preserves arbitrary field names | An `allOf` branch containing a field named `__proto__` lost that field on assignment to an ordinary object. The merged property dictionary now has a null prototype. |
| Schema fields cannot collide | `(format, description)` equal to `('text', 'example\u007c0\u007csuffix')` and `('text\u007c0\u007cexample', 'suffix')` produced one group. JSON tuples preserve the field boundaries now. Grouping still compares the displayed projection, so two schemas differing only in unshown constraints can share a group. |
| Every tag yields one copy per endpoint | `tags = ['a', 'a']` yields two detail blocks on one sheet. Multiplicity is retained for compatibility. |
| Every server gets a unique role | With only `https://prod.example`, the fallback development index and production match are both zero. Both rows point at the same server. This existing behavior is retained. |
| All OpenAPI operations are exported | A path with GET and TRACE yields only GET. The supported method list excludes TRACE. |

## Historical regression map

| Commits | Executable evidence |
| --- | --- |
| `e071fe1`, `4c02550`, `4646317`, `a0124c8` | `bun test tests/transformer.test.ts tests/cli.test.ts` exercises method ordering, query arrays, example precedence and all 24 combinations of version or build-date sources. |
| `f09cfca`, `b6cebe2`, `414861f`, `111eeaa` | `bun test tests/writer.test.ts tests/utils/common.test.ts` checks eight tag subsets, saved borders, unmerging, required markers in parameters and nested bodies, and five families of 125 names. |
| `182a810`, `111eeaa`, `61ea8ad`, `1e90b0b` | `bun test tests/transformer.test.ts` exercises 12 override cases, all 40 sequences of up to three tags over three names, file grouping, collisions and 24 combinations of composition keyword, property name and enclosing object or array in both requests and responses. |
| `df0023d`, `b7e0c02`, `a7e4ac8`, `2c42f5d` | `bun test tests/static.e2e.test.ts` exercises Chromium with markup in server labels and edited URL inputs, relative references, failed responses, authentication on/off and tab order at download time. |
| `c81e15d`, `02353f5`, `d7799cc`, `0926101`, `1cff3ea`, `36103c9`, `738e5fe` | `bun test tests/workflows.test.ts` runs the comment script against mock issues, exercises four manual/push tag cases and six nightly cases with fake Git, and checks permissions and paths. |
| `3e54c64`, `52ee1bf`, `f4d2273` | `gradlew -p gradle-plugin check` runs 38 plugin tests including manifest validation and input protection. `bun test tests/workflows.test.ts` checks that preview triggers cover every source file and that releases upload all five executables. |
| `a6c7e51`, `d53d46b`, `ecb3abe`, `f4d2273`, `8d6376e`, `dbaecc2`, `d038e41`, `7076094` | Workflow structure and shell syntax checks cover draft upload order, publication, browser setup and main build deployment. Live GitHub authorization and deployment are untested. |

The old Pages architecture (`073f525`, `836de1b`) was superseded. The tests check current deployment conditions. Formatting fixes (`d2a9663`, `270afc8`) are checked by `bun run lint`. Some checks above are structural or example-based. Commit messages alone cannot establish a complete inventory of past bugs.

## Reproduction

Run these in PowerShell with locked dependencies and Playwright Chromium installed.

```powershell
bun test tests/performance.test.ts -t '100개'
$env:OTD_BENCH_ENDPOINTS = '10000'
bun test tests/performance.test.ts -t 'single-tag'
Remove-Item Env:OTD_BENCH_ENDPOINTS
```

The CLI fixture contains 93 extracted endpoints. The second benchmark cycles those endpoints, assigns distinct `/items/{i}` paths and a single `x` tag, and times only `createWorkbook`. It checks all paths in order outside the timed region. Serialization, ZIP compression and disk writes are excluded. Use the same benchmark harness on each revision for comparison.

### Measurements on Windows with Bun 1.4.5 and ExcelJS 4.4.0

| Workload | Original | Revised | Interpretation |
| --- | ---: | ---: | --- |
| CLI, 93 operations, alternating runs | 414 ms | 396.5 ms | Ten timed fresh processes per revision after one warm-up each, alternating which ran first. Separate five-run medians were 400.06 and 429.40 ms. The difference is small and inconsistent. |
| CLI help, version and missing input, medians of seven fresh processes each | 263, 265, 272 ms | 33, 28, 31 ms | Compared immediately before and after deferred dependency loading using `bun run src/index.ts` |
| 1,000 operations in one group, construction through `xlsx.writeBuffer()` | 3.619 s | 0.976 s | 3.7× using the mean of two runs per writer in original, revised, revised, original order |
| 10,000 operations in one group, construction only | 787.204 s | 1.577 s | About 499× in the standalone comparison, both with 137,500 detail rows. The earlier revised writer took 1.603 s. |

The original standalone run can take over 13 minutes. To repeat it on the old code, copy the benchmark test across and increase its explicit 30-second timeout. Concurrent processes and warm caches affect these measurements. The four serialized 1,000-operation buffers were each 323,872 bytes. The large speedup applies to many merges on a single sheet. Splitting the same operations among many tags reduces the original scan cost.

### Source size and visual parity

Physical lines including comments and whitespace under `src` went from 3,856 to 1,922 (50.2% fewer), including both new shared modules. This includes consolidation of short CSS rules and shorter documentation. Counting `scripts` and `gradle-plugin/src/main` as well gives 4,913 to 2,786 (43.3% fewer). Plugin main sources went from 947 to 813 lines while gaining validation, and build scripts from 110 to 51. Neither count includes tests, generated bundles, wrappers or build configuration. Chromium produced identical full-page screenshots and element positions for all six tabs of `complete.yaml` at both 520 px and 1,280 px viewport widths before and after the CSS changes. `bun run build:exe` produced all five release executables, and the Windows binary reported the expected version.

A one-time differential check against `01a72ea` compared CLI options or error code, message and hint for all 22,621 sequences of length 0 through 4 over `-v --version -h --help -f --force -o --output -x`, the empty string, `a` and `b`. All matched. On identical extracted input, the two writers also produced structurally equal JSON worksheet models for `complete`, `minimal`, `edge-cases`, `large-100-endpoints`, `no-paths`, `empty-paths` and `ref-main`. This comparison excludes ZIP metadata and does not establish byte identity.
