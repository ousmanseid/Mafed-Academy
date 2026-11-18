import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { ActorCode, Errors } from '@mafed/shared';

export interface CreateClassroomDto {
  roomCode: string;
  building: string;
  capacity: number;
  roomType?: 'Standard' | 'ScienceLab' | 'ComputerLab' | string;
}

export interface UpdateClassroomDto {
  capacity?: number;
  roomType?: string;
  building?: string;
}

/**
 * Enterprise Physical Classroom & Facility Management Service
 * Source Authority: MOD-04, IC-05
 *
 * Rules:
 * - Room code must be unique across the institution
 * - Capacity must be positive (between 10 and 200)
 * - Tracks physical room availability for timetable conflict detection (IC-05)
 * - Full audit trail recorded (SC-21)
 */
@Injectable()
export class ClassroomService {
  private readonly logger = new Logger(ClassroomService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Create classroom (MOD-04)
   */
  async createClassroom(dto: CreateClassroomDto, actorUserId: string) {
    if (dto.capacity < 10 || dto.capacity > 200) {
      throw Errors.validation('Classroom capacity must be between 10 and 200 desks.');
    }

    const existing = await this.prisma.classroom.findUnique({
      where: { roomCode: dto.roomCode },
    });

    if (existing) {
      throw Errors.conflict(
        `Classroom with code '${dto.roomCode}' already exists.`,
        'DUPLICATE_ROOM_CODE',
      );
    }

    const classroom = await this.prisma.classroom.create({
      data: {
        roomCode: dto.roomCode.trim().toUpperCase(),
        building: dto.building.trim(),
        capacity: dto.capacity,
        roomType: dto.roomType || 'Standard',
      },
    });

    await this.audit.log({
      entityType: 'Classroom',
      entityId: classroom.id,
      action: 'CREATE',
      actorCode: ActorCode.ACT_02,
      afterState: {
        roomCode: classroom.roomCode,
        building: classroom.building,
        capacity: classroom.capacity,
        roomType: classroom.roomType,
      },
    });

    this.logger.log(`Created classroom '${classroom.roomCode}' (Capacity: ${classroom.capacity})`);
    return classroom;
  }

  /**
   * Update classroom capacity or type
   */
  async updateClassroom(classroomId: string, dto: UpdateClassroomDto, actorUserId: string) {
    const existing = await this.prisma.classroom.findUnique({
      where: { id: classroomId },
    });

    if (!existing) {
      throw Errors.notFound(`Classroom ${classroomId} not found.`);
    }

    if (dto.capacity !== undefined && (dto.capacity < 10 || dto.capacity > 200)) {
      throw Errors.validation('Classroom capacity must be between 10 and 200 desks.');
    }

    const updated = await this.prisma.classroom.update({
      where: { id: classroomId },
      data: {
        capacity: dto.capacity !== undefined ? dto.capacity : existing.capacity,
        roomType: dto.roomType || existing.roomType,
        building: dto.building || existing.building,
      },
    });

    await this.audit.log({
      entityType: 'Classroom',
      entityId: classroomId,
      action: 'UPDATE',
      actorCode: ActorCode.ACT_02,
      beforeState: { capacity: existing.capacity, roomType: existing.roomType },
      afterState: { capacity: updated.capacity, roomType: updated.roomType },
    });

    return updated;
  }

  /**
   * Retrieve classroom by ID
   */
  async getClassroom(classroomId: string) {
    const classroom = await this.prisma.classroom.findUnique({
      where: { id: classroomId },
      include: {
        sections: true,
      },
    });

    if (!classroom) {
      throw Errors.notFound(`Classroom ${classroomId} not found.`);
    }

    return classroom;
  }

  /**
   * List all classrooms
   */
  async listClassrooms(filter?: { roomType?: string; building?: string }) {
    return await this.prisma.classroom.findMany({
      where: {
        roomType: filter?.roomType,
        building: filter?.building,
      },
      orderBy: { roomCode: 'asc' },
    });
  }
}
