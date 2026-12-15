"""Create a dedicated immutable Bedrock guardrail version. Never edit another guardrail."""
import json
import time

import boto3
from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Provision the ColonXAI guardrail and print the region, ID and published version."

    def add_arguments(self, parser):
        parser.add_argument("--region", required=True)

    def handle(self, *args, **options):
        config = json.loads((settings.BASE_DIR / "deploy/colonxai-guardrail.json").read_text())
        region = options["region"]
        try:
            client = boto3.client("bedrock", region_name=region)
            matches = [g for page in client.get_paginator("list_guardrails").paginate()
                       for g in page["guardrails"] if g["name"] == config["name"]]
            if matches:
                raise CommandError("A ColonXAI guardrail already exists. Review it in AWS before using it.")
            created = client.create_guardrail(**config)
            key = created["guardrailId"]
            self.stdout.write(f"BEDROCK_REGION={region}\nBEDROCK_GUARDRAIL_ID={key}")
            self.wait_ready(client, key, "DRAFT")
            version = client.create_guardrail_version(guardrailIdentifier=key, description="ColonXAI chat v1")["version"]
            self.wait_ready(client, key, version)
            self.stdout.write(f"BEDROCK_GUARDRAIL_VERSION={version}")
        except (ClientError, BotoCoreError) as exc:
            raise CommandError(str(exc)) from exc

    def wait_ready(self, client, key, version):
        for _ in range(40):
            result = client.get_guardrail(guardrailIdentifier=key, guardrailVersion=version)
            if result["status"] == "READY":
                return
            if result["status"] == "FAILED":
                raise CommandError(str(result.get("statusReasons", "Creation failed")))
            time.sleep(2)
        raise CommandError("Timed out waiting for Bedrock. Review the resource in AWS.")
