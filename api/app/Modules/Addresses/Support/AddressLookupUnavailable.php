<?php

namespace App\Modules\Addresses\Support;

use RuntimeException;

/** The lookup services couldn't be reached, as opposed to having no match. */
class AddressLookupUnavailable extends RuntimeException {}
