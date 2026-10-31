#!/usr/bin/env python3
"""Exercise 60 concurrent RPC callers in a disposable, network-isolated DB.

This bypasses GoTrue, PostgREST, Realtime and venue networking. It is a database
correctness/concurrency check, not a hosted plan benchmark or auth load test.
"""
import concurrent.futures
import json
import subprocess
import sys
import threading
import time
import uuid

container = sys.argv[1]
if not container.startswith("quiznight-contract-test-"):
    raise SystemExit("Use only the disposable container created by test-database-local.sh")
network = subprocess.check_output(["docker", "inspect", "--format", "{{.HostConfig.NetworkMode}}", container], text=True).strip()
if network != "none":
    raise SystemExit("Capacity checks require a network-isolated test container")
players = [str(uuid.uuid4()) for _ in range(60)]
host, deck, slide, event = [str(uuid.uuid4()) for _ in range(4)]

def sql(text):
    result = subprocess.run(["docker", "exec", "-i", container, "psql", "-X", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-Atq"], input=text, text=True, capture_output=True, timeout=30)
    if result.returncode:
        raise RuntimeError(result.stderr)
    return result.stdout.strip()

def literal(value):
    return "'" + str(value).replace("'", "''") + "'"

def as_json(value):
    return literal(json.dumps(value)) + "::jsonb"

def rpc(action, payload):
    return f"public.quiz_api({literal(action)},{as_json(payload)})"

def caller(user, action, payload):
    return "begin; set local statement_timeout='12s'; set local role authenticated; " + f"set local request.jwt.claims={literal(json.dumps({'sub': user}))}; select {rpc(action, payload)}; commit;"

def call(user, action, payload):
    return json.loads(sql(caller(user, action, payload)))

def burst(label, action, payload, alongside=()):
    jobs = [(user, action, payload(user)) for user in players] + list(alongside)
    barrier = threading.Barrier(len(jobs))
    def run(job):
        barrier.wait(timeout=10)
        started = time.perf_counter()
        value = call(*job)
        return value, (time.perf_counter() - started) * 1000
    started = time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(jobs)) as pool:
        values = list(pool.map(run, jobs))
    elapsed = time.perf_counter() - started
    timings = sorted(v[1] for v in values[:60])
    print(f"{label}: 60/60 passed; batch {elapsed:.2f}s; p95 {timings[56]:.0f}ms (includes Docker/psql startup)", flush=True)
    if alongside:
        print(f"  Plus {len(alongside)} overlapping status polls/presenter actions passed", flush=True)
    return [v[0] for v in values[:60]]

coffees = []
samples = []
for i in range(20):
    cid = str(uuid.uuid4())
    coffees.append(dict(id=cid, name=f"Coffee {i+1}", roaster="Capacity fixture", origin="Ethiopia", country="231", continent="Africa", process="washed", fermentation="traditional", altitude=1800, varietal="", notes="", decaf=False))
    samples.append(dict(id=str(uuid.uuid4()), label=str(i+1), coffeeId=cid))
choices = {"process": ["washed", "honey", "natural"], "fermentation": ["traditional", "advanced"], "country": ["231", "170"], "continent": ["Africa", "Asia"], "altitude": ["higher", "lower"], "decaf": ["yes", "no"]}
config = dict(mode="identify", durationMinutes=30, labelStyle="numbers", instructions="", fields=dict(process=True, fermentation=True, origin="country", altitude=True, altitudeThreshold=1700), points=dict(process=1, fermentation=1, origin=1, altitude=1, match=1), coffees=coffees, samples=samples, questions=[dict(id=kind, kind=kind, label=kind, enabled=True, points=1, input="buttons", options=[dict(id=v, label=v) for v in options]) for kind, options in choices.items()])
config["presentation"] = dict(intro="", showJoin=True, showProgress=True, showCoffees=True, showFavourites=True, showStandings=True, partnerLogos=[dict(name="Sample Coffee", url="https://example.test/sample.svg")])
users = ",".join(f"({literal(p)},null,null,true)" for p in players)
sql(f"insert into auth.users(id,email,email_confirmed_at,is_anonymous) values({literal(host)},'capacity@example.invalid',now(),false),{users}; insert into quiz_private.host_emails values('capacity@example.invalid');")
new_host = str(uuid.uuid4())
sql(f"insert into auth.users(id,email,email_confirmed_at,is_anonymous) values({literal(new_host)},'new-host@example.invalid',now(),false);")
try:
    call(new_host, "library", {})
    raise AssertionError("Unlisted host bypassed the registration gate")
except RuntimeError as error:
    assert "Host access" in str(error)
sql("update quiz_private.host_registration set enabled=true;")
try:
    call(new_host, "library", {})
    raise AssertionError("Direct email signup bypassed server host verification")
except RuntimeError as error:
    assert "Host access" in str(error)
sql(f"update auth.users set raw_app_meta_data='{{\"host_registration_verified\":true}}' where id={literal(new_host)};")
assert "decks" in call(new_host, "library", {})
sql("update quiz_private.host_registration set enabled=false;")
call(host, "tasting_setup_save", {"event": dict(id=event, title="Capacity tasting", config=config, revision=0)})
run = call(host, "tasting_setup_host", {"id": event})["id"]
assert call(host, "tasting_state", {"id": run})["config"]["presentation"]["partnerLogos"][0]["name"] == "Sample Coffee"
burst("Tasting joins", "tasting_join", lambda p: dict(id=run, name=f"Person {players.index(p)+1}", email=f"p{players.index(p)}@example.invalid"))
call(host, "tasting_action", {"id": run, "command": "start"})
pulses = burst("Active tasting status pings", "tasting_pulse", lambda _: dict(id=run))
assert all(p["status"] == "open" for p in pulses)
answers = [dict(sampleId=s["id"], responses=dict(process="washed", fermentation="traditional", country="231", continent="Africa", altitude="higher", decaf="no")) for s in samples]
overlapping = [(p, "tasting_pulse", dict(id=run)) for p in players[:8]]
overlapping += [(host, "tasting_present", dict(id=run, section="progress", page=0, step=0)) for _ in range(4)]
burst("Twenty-coffee submissions", "tasting_submit", lambda _: dict(id=run, answers=answers), alongside=overlapping)
receipts = burst("Duplicate form receipts", "tasting_submit", lambda _: dict(id=run, answers=[]))
assert all(r.get("duplicate") is True for r in receipts)
state = call(host, "tasting_state", {"id": run})
assert state["submittedCount"] == 60
assert state["presentationSection"] == "progress"
assert len(state["standings"]) == 60 and all(p["score"] == 120 for p in state["standings"])
call(host, "tasting_action", {"id": run, "command": "close"})
call(host, "tasting_action", {"id": run, "command": "reveal"})
burst("Published phone reviews", "tasting_state", lambda _: dict(id=run))

question = dict(id=slide, kind="question", title="Capacity?", options=["Yes", "No"], correct=[0], duration=30, scoring="fixed", delivery="single", theme="cream", preferenceMode="single")
call(host, "save_deck", {"deck": dict(id=deck, title="Capacity quiz", slides=[question], revision=0)})
session = call(host, "create_session", dict(deckId=deck, title="Capacity quiz", mode="solo", autoFlow=True))
burst("Quiz joins", "join", lambda p: dict(code=session["code"], name=f"Person {players.index(p)+1}", players=[]))
call(host, "host_action", dict(id=session["id"], command="begin"))
state = call(host, "state", {"id": session["id"]})
attempt = state["attempt"]
sql(f"update quiz_private.attempts set opened_at=clock_timestamp()-interval '1 second',deadline=clock_timestamp()+interval '180 seconds' where id={literal(attempt)};")
payload = dict(id=session["id"], attempt=attempt, slideId=slide, answer=0)
burst("Simultaneous quiz answers", "answer", lambda _: payload)
receipts = burst("Duplicate quiz receipts", "answer", lambda _: payload)
assert all(r.get("duplicate") is True for r in receipts)
state = call(host, "state", {"id": session["id"]})
assert state["answeredCount"] == 60 and state["closeReason"] == "all"
sql(f"update quiz_private.responses set received_at=clock_timestamp()-interval '6 seconds' where attempt_id={literal(attempt)};")
reviews = burst("Quiz result reads", "state", lambda _: dict(id=session["id"]))
assert all(s["phase"] == "revealed" and s["myAnswers"][0]["points"] == 1000 for s in reviews)
print("60-participant database check passed: fixed scoring, final tallies, automatic reveal and idempotent retries. No hosted traffic generated.", flush=True)
