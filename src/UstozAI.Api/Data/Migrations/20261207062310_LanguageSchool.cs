using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UstozAI.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class LanguageSchool : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ActiveSubject",
                table: "user_preferences",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "LessonIndex",
                table: "student_progress",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "LessonsCompleted",
                table: "student_progress",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "AnswersJson",
                table: "homework_tasks",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ContentJson",
                table: "homework_tasks",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "GenState",
                table: "homework_tasks",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Level",
                table: "homework_tasks",
                type: "character varying(8)",
                maxLength: 8,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ResultJson",
                table: "homework_tasks",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Score",
                table: "homework_tasks",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "SubmittedAt",
                table: "homework_tasks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Topic",
                table: "homework_tasks",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_homework_tasks_UserId_CreatedAt",
                table: "homework_tasks",
                columns: new[] { "UserId", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_homework_tasks_UserId_CreatedAt",
                table: "homework_tasks");

            migrationBuilder.DropColumn(
                name: "ActiveSubject",
                table: "user_preferences");

            migrationBuilder.DropColumn(
                name: "LessonIndex",
                table: "student_progress");

            migrationBuilder.DropColumn(
                name: "LessonsCompleted",
                table: "student_progress");

            migrationBuilder.DropColumn(
                name: "AnswersJson",
                table: "homework_tasks");

            migrationBuilder.DropColumn(
                name: "ContentJson",
                table: "homework_tasks");

            migrationBuilder.DropColumn(
                name: "GenState",
                table: "homework_tasks");

            migrationBuilder.DropColumn(
                name: "Level",
                table: "homework_tasks");

            migrationBuilder.DropColumn(
                name: "ResultJson",
                table: "homework_tasks");

            migrationBuilder.DropColumn(
                name: "Score",
                table: "homework_tasks");

            migrationBuilder.DropColumn(
                name: "SubmittedAt",
                table: "homework_tasks");

            migrationBuilder.DropColumn(
                name: "Topic",
                table: "homework_tasks");
        }
    }
}
