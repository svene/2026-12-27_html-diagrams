# Diagrams from existing code

The skill `microservice-diagrams` for [Claude Code](https://claude.com/claude-code) reads the code of a project and draws
its [landscape](LANDSCAPE.md) or [whitebox](WHITEBOX.md). It knows Quarkus, and Quarkus projects with the
[Triptych architecture](https://github.com/svene/2026-12-06_tta) (TTA).

## Install

Clone this repo and link the skill once, from the folder of the repo:

```sh
ln -s "$PWD/skills/microservice-diagrams" ~/.claude/skills/microservice-diagrams
```

The skill reads the documentation in this repo and copies `lib` from it, so the repo has to stay in place. An update of the
repo also updates the skill.

## Use

Start Claude Code in the project and call the skill, or just ask for a diagram:

| You want | Example |
|---|---|
| the inside of one service | `/microservice-diagrams whitebox` |
| several services and what connects them | `/microservice-diagrams landscape of ../orders, ../billing and ../shipping` |
| both, linked | `/microservice-diagrams landscape of ../orders and ../billing, with a whitebox for each` |
| another output folder | `/microservice-diagrams whitebox, output in docs/architecture` |
| diagrams brought up to date after code changes | `/microservice-diagrams update the existing diagrams` |

For a landscape, all its projects have to be on your disk. A service without its code can only appear as an external one.

## Result

- HTML pages in `docs/diagrams/`, with a copy of `lib` next to them; open them in a browser.
- A service with more than about 15 ports on one side gets two pages: an overview with grouped ports, and a detailed one.
- Each page says what is grouped and what is not drawn. The answer in Claude Code also names what is uncertain, for example a
  topic without a known consumer. Check these points first.
- Nothing is committed. Review the pages, then commit them yourself.

## Add a technology

`SKILL.md` has the steps, which are the same for every technology. `references` has a file per technology that says how to
find the ports. For another one, such as Spring, add a file there and a row to the table in step 2 of `SKILL.md`.
