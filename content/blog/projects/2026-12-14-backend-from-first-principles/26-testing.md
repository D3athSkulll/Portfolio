---
title: 26. Testing for backend engineers
---

*Video: [26. Testing for Backend Engineers](https://www.youtube.com/watch?v=HgVrfHX92y4) (85 min)*

Twenty-five chapters of concepts and not one test. That was on purpose. **A bad, hurried or incomplete test is more harmful than no test**, because it gives false confidence. So rather than tacking a little testing onto each topic, here it is properly.

- this page: what a test is, the runner, assertions, regressions, and kinds of test
- [Test doubles](./26.1-test-doubles.md): stand-ins, what to check, and code you can test
- [Database, network and time](./26.2-database-network-time.md): testing against the outside world, and flaky tests
- [TDD, coverage and code quality](./26.3-tdd-coverage-quality.md)

The scope is what a backend engineer writes and runs themselves, about **80%** of the testing in a normal team. Not manual QA, test management tools, mobile testing or browser automation.

The application under test is the **task board** from [real-time](./25-real-time.md): about 11 Go files, with `cmd/board` for the binary and `internal/` holding `board` (tasks and columns), `hub` (rooms and subscribers), `bus` (an interface with two methods: one implementation in process, one on Redis), `store` (three methods, Postgres behind them) and `httpapi` (the whole route table). It has **no tests yet**. You do not need to know Go.

## A test is a program

**A test is a second program that runs your program and makes claims about what happened.**

There are many reasons to write one: a goal to code towards (test-driven development), guidance, documentation. The most useful is catching **regressions**.

With no tools at all, this is already a test:

```go
func yourTest() {
    out := yourBackend(7)
    if out != 20 {
        panic("want 20")
    }
}
```

Call the code with inputs you chose, look at the output, complain if it is not what you expected. Writing runners, conditions and mocks by hand does not scale across teams, which is why testing libraries exist: solve it once.

## The runner

A **test runner** finds your test files, runs them and reports how many passed and failed. The first test of the board, with a mistake made on purpose:

```go
func TestMoveChangesColumn(t *testing.T) {
    b := New("r1", []Task{{ID: "t_1", Title: "write a test", Column: "todo"}}, 50)

    ev, err := b.Move("t_1", "doing", "ava")

    if err != nil {
        t.Fatalf("Move returned %v, want nil", err)
    }
    if ev.Task.Column != "done" {
        t.Errorf("task t_1 is in %q after one move, want %q", ev.Task.Column, "done")
    }
}
```

```text
--- FAIL: TestMoveChangesColumn (0.00s)
    board_test.go:14: task t_1 is in "doing" after one move, want "done"
```

File, line, what it wanted and what it got. Fix the expectation and it passes.

What happens behind it? `go test -work` keeps the build folder, and in it is a file you never wrote, `_testmain.go`: `package main`, a list of every test function found, and a `func main` calling `testing.MainStart` and `os.Exit`. `go test -x` prints the commands: it links a binary called `board.test` and runs it. In any language, **the runner writes the `main` function for you** and collects the results.

<div class="prose-diagram">
  <img src="./images/26-runner.svg" alt="From the video: the runner turns test files into one binary and a report" />
</div>

## Assertions

An **assertion** is a check that fails the test when a condition is not true. Most languages use a library (`assertEquals(want, got)`). Go has no assert function in its standard library: you write an `if` and call `t.Errorf` with your own message.

Whichever you use, **make the message useful**. `expected 5, got 3` gives no ID, column or count. `task t_4 is in "doing" after 2 moves, want "done"` says what failed, where and by how much.

> [!NOTE]
> `t.Errorf` records the failure and carries on; `t.Fatalf` stops that test. Use the second when the following checks make no sense, as after an unexpected error.

## Regressions

A **regression** is a bug you already fixed that comes back, usually because someone changed a function, an interface or some behaviour. The test suite runs in **CI** (GitHub Actions, for instance) on **every pull request, before the merge**; a failure blocks it, instead of a user finding it.

That is the most useful thing about a suite: you can **move fast**, adding features without worrying about the old ones, because every bug you have pinned stays pinned.

## Kinds of test

**Unit test:** one unit of code in isolation. What is a unit: a function, a struct, a package, a service? **There is no universal answer**; you learn to recognise it. A function that calls others can be tested with the real ones or with stand-ins, and both can count.

The demo checks the same move four ways:

| Test | What is wired in | Time |
|---|---|---|
| solitary | a bus that only records what it was asked, a stub hub | 0.00s |
| sociable | the real bus and hub; a subscriber really hears it | 0.00s |
| end to end | a real HTTP server on a real port, a real `POST` | 0.00s |
| store | a real Postgres | 10.377s |

The test that went through the whole HTTP stack cost nothing. The expensive one **left the process**. What costs is not how much code a test covers, but whether it goes outside.

**Integration test:** two or more parts working together, usually your code and something you did not write, such as a database.

**End-to-end test:** the whole system, the way a user goes through it: log in, get a token, open the dashboard, call the API, create a task. An integration test need not follow the user's route; it can create a task without going through the login middleware.

### The pyramid

Many unit tests at the base, fewer integration tests, a cap of end-to-end tests. It is really about **cost**: the higher you go, the slower and more expensive (CPU, memory, time). It has been a useful guide, and the source of years of argument.

### A better question

Instead of "how much does this test cover?", ask **"what is it allowed to touch?"**

| Size | May touch |
|---|---|
| **small** | one process: no network, database, filesystem or artificial sleeping |
| **medium** | the same machine: a local Postgres or Redis in a container, no internet |
| **large** | anything |

Nobody can prove whether something is "a unit test". A machine **can** check whether a test opened a socket, so this is a rule you can enforce, not an opinion. And it attacks flakiness: inside the machine there is no internet, no other server's clock, and results can be made deterministic.

<div class="prose-diagram">
  <img src="./images/26-sizes.svg" alt="From the video: nested boxes for small, medium and large tests by what they may touch" />
</div>

> [!NOTE]
> These are Google's "test sizes". The limits are enforced only if your setup enforces them, for example by running tests in a sandbox with no network.

### Other names

These say what a test is **for**, not how much it touches:

| Name | Purpose |
|---|---|
| regression | catch bugs you have already had |
| functional | check the feature against its specification |
| performance | speed, memory, CPU |
| security | nothing crosses a boundary it should not: containers, filesystem, cookies, privacy |

They combine freely with the three scopes: a pinned bug as a unit test, a specification run against a real database, a privacy walk end to end.

> [!NOTE]
> The video links functional testing to writing tests first. A functional test is defined by what it checks, whether it was written before the code or after.

## Recap

- A test is a second program that **makes claims** about yours; a runner writes its `main`.
- The main payoff is catching **regressions**, on every pull request.
- Unit, integration and end to end describe scope; **small, medium, large** make it enforceable.

Next: [test doubles](./26.1-test-doubles.md).
