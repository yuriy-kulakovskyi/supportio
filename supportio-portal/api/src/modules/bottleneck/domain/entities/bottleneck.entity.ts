import { NewBottleneck } from '@modules/bottleneck/domain/interfaces/bottleneck.interface';

// A problem an agent resolved on a call, as the call engine learned it. The
// engine owns the content: the business can delete a case, never edit it.
export class BottleneckEntity {
  constructor(
    public readonly id: string,
    public readonly businessId: string,
    public readonly agentId: string,
    public readonly callId: string,
    public readonly problem: string,
    public readonly resolution: string,
    public readonly learnedAt: Date,
    public readonly createdAt: Date,
    private deletionDate: Date | null,
  ) {}

  public static create(data: NewBottleneck, now: Date): BottleneckEntity {
    return new BottleneckEntity(
      data.id,
      data.businessId,
      data.agentId,
      data.callId,
      data.problem,
      data.resolution,
      data.learnedAt,
      now,
      null,
    );
  }

  public get deletedAt(): Date | null {
    return this.deletionDate;
  }

  public get isDeleted(): boolean {
    return this.deletionDate !== null;
  }

  // Deleting twice keeps the first date: the business sees one deletion,
  // and the engine is told once.
  public delete(now: Date): void {
    this.deletionDate ??= now;
  }
}
