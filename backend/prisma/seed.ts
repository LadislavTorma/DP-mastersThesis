import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";

const prisma = new PrismaClient();

// Helpers
function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomFloat(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function randomDate(daysAgo: number): Date {
  const now = new Date();
  const randomMs = Math.random() * (daysAgo * 24 * 60 * 60 * 1000);
  return new Date(now.getTime() - randomMs);
}

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

async function seed() {
  console.log("🌱 Seeding database...");

  // Clear existing data
  await prisma.testAttempt.deleteMany();
  await prisma.testReference.deleteMany();
  await prisma.test.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
  console.log("✓ Cleared existing data");

  // Create professor
  const professorPassword = await hashPassword("professor123");
  const professor = await prisma.user.create({
    data: {
      email: "professor@example.com",
      fullName: "Prof. Ján Školiteľ",
      passwordHash: professorPassword,
      role: "PROFESSOR",
      isActive: true,
    },
  });
  console.log(`✓ Created professor: ${professor.email}`);

  // Create students
  const students = [];
  const studentNames = [
    "Ladislav Torma",
    "Katarina Kováčová",
    "Roman Szabó",
    "Zuzana Vavrinová",
    "Michal Horváth",
  ];

  for (let i = 0; i < studentNames.length; i++) {
    const studentPassword = await hashPassword(`student${i + 1}123`);
    const student = await prisma.user.create({
      data: {
        email: `student${i + 1}@example.com`,
        fullName: studentNames[i],
        passwordHash: studentPassword,
        role: "STUDENT",
        isActive: true,
      },
    });
    students.push(student);
  }
  console.log(`✓ Created ${students.length} students`);

  // Test IDs must match frontend configs exactly.
  const testDefs = [
    {
      id: "measuring_exam_1",
      slug: "measuring_exam_1",
      title: "Measuring exam 1",
      modality: "CT",
    },
    {
      id: "mpr_exam_1",
      slug: "mpr_exam_1",
      title: "MPR lines exam 1",
      modality: "CT",
    },
    {
      id: "segmentation_exam_1",
      slug: "segmentation_exam_1",
      title: "Segmentation exam 1",
      modality: "CT",
    },
  ];

  const tests = await Promise.all(
    testDefs.map((def) =>
      prisma.test.create({
        data: {
          id: def.id,
          slug: def.slug,
          title: def.title,
          modality: def.modality,
          isPublished: true,
          authorId: professor.id,
        },
      })
    )
  );
  console.log(`✓ Created ${tests.length} tests`);

  // Create test attempts (5 per student per test)
  let attemptCount = 0;
  for (const student of students) {
    for (const test of tests) {
      const attemptCountForTest = 5; // Exactly 5 attempts per student per test
      for (let i = 0; i < attemptCountForTest; i++) {
        const passedCount = randomInt(0, test.id.includes("segmentation") ? 3 : 5);
        const totalTasks = test.id.includes("segmentation") ? 3 : 5;
        const scorePercent = (passedCount / totalTasks) * 100;
        const finishedDate = randomDate(60); // Last 60 days

        await prisma.testAttempt.create({
          data: {
            userId: student.id,
            testId: test.id,
            scorePercent,
            passedCount,
            totalTasks,
            finishedAt: finishedDate,
            startedAt: new Date(finishedDate.getTime() - randomInt(600, 3600) * 1000), // 10 min - 1 hour before finished
            durationSec: randomInt(600, 3600),
            summaryJson: {
              note: `Attempt ${i + 1}`,
              timestamp: finishedDate.toISOString(),
            },
          },
        });
        attemptCount++;
      }
    }
  }
  console.log(`✓ Created ${attemptCount} test attempts`);

  console.log("\n✅ Seed completed!");
  console.log("\nLogin credentials:");
  console.log("Professor: professor@example.com / professor123");
  console.log("\nStudents:");
  students.forEach((s, i) => {
    console.log(`  ${s.fullName}: ${s.email} / student${i + 1}123`);
  });
}

seed()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
