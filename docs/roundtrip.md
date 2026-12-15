# Round-trip: where the line is

keifu-tui (0.12.0) has no port that returns the current selection to the
outside. Its query surface (`--query`) answers questions about data; the
interactive screen keeps its selection inside the process and exits with
only a status code.

So the honest split is:

- Plugin side, done: the `stats` action asks the genealogy a question
  (`--query stats`) and prints the answer in the pane. Read-only.
- keifu-tui side, not done: a selection-out port. The smallest honest
  form is `--select-out FILE`: on quit (or on a dedicated key), write the
  selected node id as one line of JSON, `{"schema":1,"selected":"<id>"}`,
  to FILE, mode 600, nothing else. The plugin would point it at a file
  the agent side can read, closing the reviewr-style loop: show the
  lineage, hand the chosen node back.

Until that port exists in keifu-tui, this plugin does not pretend to
return a selection.
