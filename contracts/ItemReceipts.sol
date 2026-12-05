// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from '@openzeppelin/contracts/token/ERC721/ERC721.sol';
import {Base64} from '@openzeppelin/contracts/utils/Base64.sol';
import {Strings} from '@openzeppelin/contracts/utils/Strings.sol';

/// A receipt for something that lives off-chain: a physical object, a document, a service.
/// The seller mints it with a description, lists the receipt, and delivers to whoever ends up
/// holding it. The contract records what was promised; it cannot check delivery.
contract ItemReceipts is ERC721 {
    struct Item { string name; string description; string image; string condition; string delivery; address issuer; uint64 issuedAt; }
    mapping(uint256 => Item) private items;
    uint256 public count;
    event Issued(uint256 indexed id, address indexed issuer);
    error BadField();

    constructor() ERC721('Auction3 Item Receipts', 'A3R') {}

    function issue(string calldata name, string calldata description, string calldata image, string calldata condition, string calldata delivery) external returns (uint256 id) {
        _field(name, 1, 80); _field(description, 0, 600); _field(image, 0, 300); _field(condition, 0, 120); _field(delivery, 0, 200);
        id = ++count;
        items[id] = Item(name, description, image, condition, delivery, msg.sender, uint64(block.timestamp));
        _mint(msg.sender, id);
        emit Issued(id, msg.sender);
    }

    function item(uint256 id) external view returns (Item memory) { _requireOwned(id); return items[id]; }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        Item storage it = items[id];
        bytes memory json = abi.encodePacked(
            '{"name":"', it.name, '","description":"', it.description, '","image":"', it.image,
            '","attributes":[{"trait_type":"Condition","value":"', it.condition,
            '"},{"trait_type":"Delivery","value":"', it.delivery,
            '"},{"trait_type":"Issuer","value":"', Strings.toHexString(it.issuer), '"}]}'
        );
        return string.concat('data:application/json;base64,', Base64.encode(json));
    }

    /// Keeps the on-chain JSON valid: no quotes, backslashes or control characters.
    function _field(string calldata value, uint256 min, uint256 max) private pure {
        bytes calldata b = bytes(value);
        if (b.length < min || b.length > max) revert BadField();
        for (uint256 i; i < b.length; ++i) if (b[i] == 0x22 || b[i] == 0x5c || uint8(b[i]) < 0x20) revert BadField();
    }
}
