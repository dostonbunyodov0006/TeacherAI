using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UstozAI.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class DataIntegrityFixes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "ActiveSubject",
                table: "user_preferences",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "text",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_media_assets_SessionId_Kind_CreatedAt",
                table: "media_assets",
                columns: new[] { "SessionId", "Kind", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_homework_tasks_UserId_Subject_SubmittedAt",
                table: "homework_tasks",
                columns: new[] { "UserId", "Subject", "SubmittedAt" },
                filter: "\"SubmittedAt\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_chat_messages_SessionId_CreatedAt",
                table: "chat_messages",
                columns: new[] { "SessionId", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_media_assets_SessionId_Kind_CreatedAt",
                table: "media_assets");

            migrationBuilder.DropIndex(
                name: "IX_homework_tasks_UserId_Subject_SubmittedAt",
                table: "homework_tasks");

            migrationBuilder.DropIndex(
                name: "IX_chat_messages_SessionId_CreatedAt",
                table: "chat_messages");

            migrationBuilder.AlterColumn<string>(
                name: "ActiveSubject",
                table: "user_preferences",
                type: "text",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(16)",
                oldMaxLength: 16,
                oldNullable: true);
        }
    }
}
