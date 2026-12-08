import { KnowledgeDocumentService } from '@modules/knowledge/application/services/knowledge-document.service';
import { ListKnowledgeDocumentsUseCase } from '@modules/knowledge/application/usecases/list-knowledge-documents.usecase';
import { KnowledgeDocumentEntity } from '@modules/knowledge/domain/entities/knowledge-document.entity';
import { InMemoryKnowledgeDocumentRepository } from '@modules/knowledge/tests/fakes/in-memory-knowledge-document.repository';

const at = (minute: number) =>
  new Date(`2026-12-08T10:${String(minute).padStart(2, '0')}:00Z`);

describe('ListKnowledgeDocumentsUseCase', () => {
  let documents: InMemoryKnowledgeDocumentRepository;
  let useCase: ListKnowledgeDocumentsUseCase;

  const add = async (id: string, businessId: string, minute: number) => {
    const document = KnowledgeDocumentEntity.create(
      { id, businessId, title: id, content: `About ${id}.` },
      at(minute),
    );
    await documents.save(document);
    return document;
  };

  beforeEach(() => {
    documents = new InMemoryKnowledgeDocumentRepository();
    useCase = new ListKnowledgeDocumentsUseCase(
      new KnowledgeDocumentService(documents),
    );
  });

  it('lists the business’s documents newest first, with their content', async () => {
    await add('old', 'usr_1', 1);
    await add('new', 'usr_1', 3);
    await add('mid', 'usr_1', 2);

    const listed = await useCase.execute('usr_1');

    expect(listed.map((d) => d.id)).toEqual(['new', 'mid', 'old']);
    expect(listed[0].body.content).toBe('About new.');
  });

  it('leaves out another business’s and deleted documents', async () => {
    await add('kept', 'usr_1', 1);
    await add('foreign', 'usr_2', 2);
    const deleted = await add('deleted', 'usr_1', 3);
    deleted.delete(at(4));
    await documents.save(deleted);

    const listed = await useCase.execute('usr_1');

    expect(listed.map((d) => d.id)).toEqual(['kept']);
  });

  it('is empty for a business without documents', async () => {
    await expect(useCase.execute('usr_1')).resolves.toEqual([]);
  });
});
