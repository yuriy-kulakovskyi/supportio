"""The tools as the portal registers them on every assistant.

contract/vapi-tools.json is the copy the portal is held to (its own test
compares engine-tools.ts with it). A change to a tool's definition fails
here first: update the file, then the portal's copy, then re-sync agents.
"""

import json
from pathlib import Path

from src.infrastructure.dependencies import _tools
from src.tests.fakes.services import (
    call_history_service,
    caller_profile_service,
    knowledge_service,
    resolved_case_service,
)

CONTRACT = Path("src/application/tools/contract/vapi-tools.json")


def test_the_tools_match_the_contract_the_portal_follows():
    tools = _tools(
        knowledge_service(),
        call_history_service(),
        resolved_case_service(),
        caller_profile_service(),
    )

    assert [tool.definition for tool in tools] == json.loads(CONTRACT.read_text())
