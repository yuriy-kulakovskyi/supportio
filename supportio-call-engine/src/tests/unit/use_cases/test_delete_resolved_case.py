import uuid

from src.application.use_cases.delete_resolved_case import (
    DeleteResolvedCaseCommand,
    DeleteResolvedCaseUseCase,
)
from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes import FakeBottleneckRepository, embedding_at
from src.tests.fakes.clock import NOW
from src.tests.fakes.log_context import RecordingLogContext
from src.tests.fakes.services import resolved_case_service

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")


def case(business_id: BusinessSlug) -> Bottleneck:
    return Bottleneck(
        problem="Wants to move a booking.",
        resolution="Rebooked to Friday.",
        embedding=embedding_at(0.9),
        agent_id=uuid.uuid4(),
        business_id=business_id,
        created_at=NOW,
    )


def setup(
    *cases: Bottleneck,
) -> tuple[DeleteResolvedCaseUseCase, FakeBottleneckRepository]:
    repository = FakeBottleneckRepository(list(cases))
    return (
        DeleteResolvedCaseUseCase(
            resolved_case_service(repository), RecordingLogContext()
        ),
        repository,
    )


async def test_deletes_the_case_and_keeps_the_rest():
    doomed, kept = case(ACME), case(ACME)
    use_case, repository = setup(doomed, kept)

    outcome = await use_case.execute(DeleteResolvedCaseCommand(doomed.id, ACME))

    assert outcome == "deleted"
    assert repository.bottlenecks == [kept]


async def test_an_unknown_case_changes_nothing():
    kept = case(ACME)
    use_case, repository = setup(kept)

    outcome = await use_case.execute(DeleteResolvedCaseCommand(uuid.uuid4(), ACME))

    assert outcome == "unknown"
    assert repository.bottlenecks == [kept]


async def test_never_deletes_another_business_case():
    theirs = case(GLOBEX)
    use_case, repository = setup(theirs)

    outcome = await use_case.execute(DeleteResolvedCaseCommand(theirs.id, ACME))

    assert outcome == "unknown"
    assert repository.bottlenecks == [theirs]
