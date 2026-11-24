import { NextResponse } from 'next/server';
import { ActorCode } from '@mafed/shared';
import { workflowEngine } from '@/lib/server/workflow-engine';
import { emailService } from '@/lib/server/email-service';

function checkSuperAdminAuth(req: Request): boolean {
  const actor = req.headers.get('x-user-actor') || req.headers.get('x-actor-code');
  if (actor && actor !== 'ACT_01' && actor !== 'ACT-01') {
    return false;
  }
  return true;
}

export async function GET(req: Request) {
  try {
    if (!checkSuperAdminAuth(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden: Super Administrator authority is required.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const role = searchParams.get('role') || undefined;
    const status = searchParams.get('status') || undefined;
    const search = searchParams.get('search') || undefined;

    const { actors, total } = workflowEngine.getActors({ role, status, search });
    const students = workflowEngine.getStudents();
    const auditLogs = workflowEngine.getAuditLogs();

    const activeActors = actors.filter((a) => a.status === 'ACTIVE').length;
    const metrics = {
      totalActors: total,
      activeActors,
      totalStudents: students.length,
      auditLogsCount: auditLogs.length,
      systemHealth: 'OPERATIONAL',
      lastSyncedAt: new Date().toISOString(),
    };

    return NextResponse.json({
      success: true,
      data: {
        actors,
        total,
        metrics,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to retrieve actors' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    if (!checkSuperAdminAuth(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden: Super Administrator authority is required.' }, { status: 403 });
    }

    const body = await req.json();
    const {
      actorCode,
      roleTitle,
      fullName,
      username,
      email,
      phone,
      department,
      password,
      createdBy,
    } = body;

    if (!actorCode || !roleTitle || !fullName || !username || !email || !phone) {
      return NextResponse.json(
        { success: false, error: 'Full name, role, username, email, and phone are mandatory.' },
        { status: 400 }
      );
    }

    const { actor, temporaryPassword } = workflowEngine.createActor({
      actorCode: actorCode as ActorCode,
      roleTitle,
      fullName,
      username,
      email,
      phone,
      department,
      password,
      createdBy: createdBy || 'Super Administrator (ACT-01)',
    });

    // Dispatch real email with credentials to the newly created actor
    let emailSent = false;
    let emailStatus = 'FAILED';
    try {
      const emailResult = await emailService.sendEmail({
        to: actor.email,
        toName: actor.fullName,
        subject: 'Your MAFED Academy SMIS Staff Account Credentials',
        templateType: 'ACTOR_CREDENTIALS',
        plainTextPreview: `Dear ${actor.fullName},\n\nYour staff account has been created for MAFED Academy School Management Information System.\n\nRole: ${actor.roleTitle} (${actor.actorCode})\nUsername: ${actor.username}\nTemporary Password: ${temporaryPassword}\nLogin URL: http://localhost:3000/login\n\nPlease log in and update your password on your first session.\n\nMAFED Academy Administration`,
        htmlContent: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; rounded: 16px;">
            <h2 style="color: #0C3B2E; margin-bottom: 8px;">MAFED Academy SMIS</h2>
            <p style="color: #64748b; font-size: 14px;">Institutional Staff Account Issuance</p>
            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
            <p>Dear <strong>${actor.fullName}</strong>,</p>
            <p>Your official administrative staff account has been provisioned by the Super Administrator.</p>
            <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin: 16px 0;">
              <p style="margin: 4px 0;"><strong>Role:</strong> ${actor.roleTitle} (${actor.actorCode})</p>
              <p style="margin: 4px 0;"><strong>Username:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px;">${actor.username}</code></p>
              <p style="margin: 4px 0;"><strong>Temporary Password:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px;">${temporaryPassword}</code></p>
              <p style="margin: 4px 0;"><strong>Portal Login:</strong> <a href="http://localhost:3000/login">http://localhost:3000/login</a></p>
            </div>
            <p style="font-size: 13px; color: #64748b;">Please log in using these credentials. You will be required to change your temporary password upon first authentication.</p>
            <p style="font-size: 12px; color: #94a3b8; margin-top: 24px;">Executive Office of the Super Administrator &bull; MAFED Academy SMIS</p>
          </div>
        `,
      });
      emailSent = emailResult.success;
      emailStatus = emailResult.status;
    } catch (e: any) {
      console.warn('[SuperAdmin API] Error sending actor credentials email:', e.message);
    }

    return NextResponse.json({
      success: true,
      message: `Actor account for ${actor.fullName} (${actor.username}) created successfully.`,
      data: {
        actor,
        temporaryPassword,
        emailSent,
        emailStatus,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to create actor account' },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    if (!checkSuperAdminAuth(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden: Super Administrator authority is required.' }, { status: 403 });
    }

    const body = await req.json();
    const { id, resetPassword, newPassword, updatedBy, ...patch } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'Actor ID is required.' }, { status: 400 });
    }

    if (resetPassword) {
      const { actor, temporaryPassword } = workflowEngine.resetActorPassword(id, newPassword, updatedBy);

      // Dispatch reset email
      try {
        await emailService.sendEmail({
          to: actor.email,
          toName: actor.fullName,
          subject: 'Your Password Has Been Reset - MAFED Academy SMIS',
          templateType: 'PASSWORD_RESET',
          plainTextPreview: `Dear ${actor.fullName},\n\nYour password has been reset by the Super Administrator.\n\nNew Temporary Password: ${temporaryPassword}\nLogin at: http://localhost:3000/login`,
          htmlContent: `<p>Dear ${actor.fullName},</p><p>Your temporary password is: <code>${temporaryPassword}</code></p>`,
        });
      } catch (e: any) {
        console.warn('[SuperAdmin API] Reset password email error:', e.message);
      }

      return NextResponse.json({
        success: true,
        message: `Password reset successfully for ${actor.fullName}.`,
        data: { actor, temporaryPassword },
      });
    }

    const updatedActor = workflowEngine.updateActor(id, patch, updatedBy);
    return NextResponse.json({
      success: true,
      message: `Actor account for ${updatedActor.fullName} updated successfully.`,
      data: { actor: updatedActor },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to update actor account' },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    if (!checkSuperAdminAuth(req)) {
      return NextResponse.json({ success: false, error: 'Forbidden: Super Administrator authority is required.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Actor ID is required.' }, { status: 400 });
    }

    workflowEngine.deleteActor(id);
    return NextResponse.json({
      success: true,
      message: 'Actor account deleted successfully.',
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to delete actor account' },
      { status: 400 }
    );
  }
}
