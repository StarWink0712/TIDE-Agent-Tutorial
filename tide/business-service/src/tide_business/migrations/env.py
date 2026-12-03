"""Run packaged migrations using the application's connection."""

from alembic import context

config = context.config
context.configure(connection=config.attributes["connection"], render_as_batch=True)
with context.begin_transaction():
    context.run_migrations()
